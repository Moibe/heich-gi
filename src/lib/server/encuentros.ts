import { and, eq, inArray, notInArray } from 'drizzle-orm';
import { distanceMeters, MIN_POINT_AGE_MS } from '$lib/domain/geolocation/proximity';
import { db } from './db';
import { guardarAjuste, leerAjuste } from './db/ajustes-repo';
import { puntos } from './db/schema';
import { enviarAviso } from './push';

/**
 * Reencuentros en segundo plano. La PWA cerrada no ve el GPS, pero OwnTracks sí:
 *  1. en cada respuesta a OwnTracks van los puntos más cercanos como regiones
 *     (`setWaypoints`), y es iOS quien vigila la entrada aunque nada esté abierto;
 *  2. al entrar, OwnTracks manda una `transition` con el `rid` = id del punto;
 *  3. aquí se decide si toca avisar y se manda la notificación.
 * Requiere `cmd` y `remoteConfiguration` encendidos en OwnTracks; sin ellos solo
 * queda el respaldo por distancia de cada fix, que en modo Significant es pobre.
 */

type Punto = typeof puntos.$inferSelect;

/** Con menos de ~100 m la vigilancia de regiones de iOS falla o avisa tarde */
export const RADIO_M = 100;
const RADIO_SALIDA_M = 200;
/** iOS vigila 20 regiones por app; se dejan 2 para las que se hagan a mano */
const MAX_REGIONES = 18;
/** No repetir el aviso del mismo punto si se entra y sale seguido */
const PAUSA_MS = 30 * 60 * 1000;
/** Un fix encolado sin señal puede llegar horas tarde: cuenta, pero no avisa */
const FRESCO_MS = 10 * 60 * 1000;
/** Entradas casi simultáneas (puntos vecinos) se juntan en un solo aviso */
const JUNTAR_MS = 6000;

export interface PuntoEntrante {
	id: string;
	label: string;
	lat: number;
	lon: number;
	marcadoEn: number;
	avisar: boolean;
	mensaje: string;
}

export function guardarPuntos(entrantes: PuntoEntrante[]): void {
	const ahora = Date.now();
	db.transaction((tx) => {
		for (const p of entrantes) {
			tx.insert(puntos)
				// recién marcado = estás parado ahí: no es un reencuentro
				.values({ ...p, creadoEn: ahora, dentro: ahora - p.marcadoEn < MIN_POINT_AGE_MS ? true : null })
				.onConflictDoUpdate({
					target: puntos.id,
					set: { label: p.label, avisar: p.avisar, mensaje: p.mensaje },
					// un punto ya borrado no revive porque otra pestaña vieja lo reenvíe
					setWhere: eq(puntos.borrado, false)
				})
				.run();
		}
	});
}

export function borrarPuntos(ids: string[]): void {
	if (!ids.length) return;
	db.transaction((tx) => {
		// si OwnTracks nunca lo tuvo, no hay región que quitar: se olvida de una vez
		tx.delete(puntos).where(and(inArray(puntos.id, ids), eq(puntos.enTelefono, false))).run();
		tx.update(puntos).set({ borrado: true }).where(inArray(puntos.id, ids)).run();
	});
}

/** Lo que OwnTracks confirmó tener (no lo que se le mandó) */
export function estadoTelefono(): { vigilados: string[]; confirmadoEn: number | null } {
	const c = leerAjuste('regiones_confirmadas');
	const { rids, en }: { rids: string[]; en: number | null } = c ? JSON.parse(c) : { rids: [], en: null };
	return { vigilados: rids, confirmadoEn: en };
}

// ---------------------------------------------------------------- avisos

const pendientes = new Map<string, Punto>();
let temporizador: ReturnType<typeof setTimeout> | null = null;

function avisar(p: Punto): void {
	pendientes.set(p.id, p);
	temporizador ??= setTimeout(() => {
		temporizador = null;
		const lista = [...pendientes.values()];
		pendientes.clear();
		void enviarAviso(redactar(lista));
	}, JUNTAR_MS);
}

function redactar(lista: Punto[]): Parameters<typeof enviarAviso>[0] {
	const [primero, ...resto] = lista;
	if (resto.length === 0) {
		return {
			titulo: `📍 ${primero.label}`,
			cuerpo: primero.mensaje,
			marcadoEn: primero.marcadoEn,
			tag: primero.id
		};
	}
	return {
		titulo: `📍 Regresaste a ${lista.length} lugares`,
		cuerpo: lista.map((p) => (p.mensaje ? `${p.label}: ${p.mensaje}` : p.label)).join('\n'),
		marcadoEn: null,
		tag: 'varios'
	};
}

function entrar(p: Punto, momentoMs: number): void {
	const ahora = Date.now();
	const toca =
		p.avisar &&
		p.dentro !== true &&
		// recién llegado al server y ya estabas dentro: tampoco es un reencuentro
		!(p.dentro === null && ahora - p.creadoEn < FRESCO_MS) &&
		ahora - p.marcadoEn >= MIN_POINT_AGE_MS &&
		ahora - momentoMs < FRESCO_MS &&
		(p.ultimoAviso === null || ahora - p.ultimoAviso >= PAUSA_MS);
	db.update(puntos)
		.set({ dentro: true, ...(toca ? { ultimoAviso: ahora } : {}) })
		.where(eq(puntos.id, p.id))
		.run();
	if (toca) avisar(p);
}

function salir(p: Punto): void {
	db.update(puntos).set({ dentro: false }).where(eq(puntos.id, p.id)).run();
}

// ---------------------------------------------------------------- mensajes de OwnTracks

/** `transition`: iOS detectó que entraste o saliste de una región */
export function alCruzar(rid: unknown, evento: unknown, tstS: number): void {
	if (typeof rid !== 'string') return;
	const p = db
		.select()
		.from(puntos)
		.where(and(eq(puntos.id, rid), eq(puntos.borrado, false)))
		.get();
	if (!p) return; // región hecha a mano en OwnTracks
	if (evento === 'enter') entrar(p, tstS * 1000);
	else if (evento === 'leave') salir(p);
}

/** `location`: respaldo por distancia, y de paso corrige salidas que no llegaron */
export function alMoverse(lat: number, lon: number, precision: number | null, tstS: number): void {
	const margen = precision ?? Infinity;
	for (const p of db.select().from(puntos).where(eq(puntos.borrado, false)).all()) {
		const d = distanceMeters({ lat, lon }, p);
		if (d <= RADIO_M && margen <= RADIO_M) {
			if (p.dentro !== true) entrar(p, tstS * 1000);
		} else if (d - margen > RADIO_SALIDA_M && p.dentro !== false) {
			salir(p);
		}
	}
}

/** `waypoints`: la lista de regiones que OwnTracks tiene de verdad */
export function alListarRegiones(lista: unknown): void {
	if (!Array.isArray(lista)) return;
	const regiones = lista.filter(
		(w): w is { rid: string; desc: string } =>
			typeof (w as { rid?: unknown } | null)?.rid === 'string' &&
			typeof (w as { desc?: unknown }).desc === 'string'
	);
	const rids = regiones.map((r) => r.rid);
	const propios = new Set(
		db
			.select({ id: puntos.id })
			.from(puntos)
			.where(inArray(puntos.id, rids))
			.all()
			.map((p) => p.id)
	);
	db.transaction((tx) => {
		tx.update(puntos).set({ enTelefono: true }).where(inArray(puntos.id, rids)).run();
		tx.update(puntos).set({ enTelefono: false }).where(notInArray(puntos.id, rids)).run();
		// lápidas: ya no están en el teléfono, ahora sí se pueden olvidar
		tx.delete(puntos).where(and(eq(puntos.borrado, true), eq(puntos.enTelefono, false))).run();
	});
	const nuestras = regiones.filter((r) => propios.has(r.rid));
	guardarAjuste(
		'regiones_confirmadas',
		JSON.stringify({ rids: nuestras.map((r) => r.rid), firma: firmaDe(nuestras), en: Date.now() })
	);
}

// ---------------------------------------------------------------- respuesta a OwnTracks

interface Region {
	_type: 'waypoint';
	rid: string;
	desc: string;
	lat: number;
	lon: number;
	rad: number;
	tst: number;
}

/** iOS identifica cada región por su NOMBRE: repetidos se pisarían entre sí, y
 *  OwnTracks da significado propio a `|`, `:` y a un `+` inicial */
function nombres(lista: Punto[]): Map<string, string> {
	const usados = new Set<string>();
	const salida = new Map<string, string>();
	for (const p of lista) {
		const base = p.label.replace(/[|:]/g, ' ').replace(/^[+\s]+/, '').trim().slice(0, 60) || 'Punto';
		let nombre = base;
		for (let n = 2; usados.has(nombre); n++) nombre = `${base} (${n})`;
		usados.add(nombre);
		salida.set(p.id, nombre);
	}
	return salida;
}

/** Los puntos con aviso más cercanos a donde está el teléfono */
function regionesPara(aqui: { lat: number; lon: number }): Region[] {
	const activos = db
		.select()
		.from(puntos)
		.where(eq(puntos.borrado, false))
		.orderBy(puntos.marcadoEn, puntos.id)
		.all();
	const nombre = nombres(activos);
	return activos
		.filter((p) => p.avisar)
		.map((p) => ({ p, d: distanceMeters(aqui, p) }))
		.sort((a, b) => a.d - b.d)
		.slice(0, MAX_REGIONES)
		.map(({ p }) => ({
			_type: 'waypoint',
			rid: p.id,
			desc: nombre.get(p.id)!,
			// OwnTracks compara números exactos para saber si cambió: seis decimales (~10 cm)
			lat: Number(p.lat.toFixed(6)),
			lon: Number(p.lon.toFixed(6)),
			rad: RADIO_M,
			tst: Math.floor(p.marcadoEn / 1000)
		}));
}

function firmaDe(regiones: { rid: string; desc: string }[]): string {
	return regiones
		.map((r) => `${r.rid}|${r.desc}`)
		.sort()
		.join('\n');
}

/**
 * Comandos que van en la respuesta a cada fix. OwnTracks ignora los que ya tiene
 * iguales, así que se manda siempre el juego completo: si una respuesta se pierde,
 * la siguiente lo repone sin llevar la cuenta.
 */
export function comandosPara(lat: number, lon: number): unknown[] {
	const regiones = regionesPara({ lat, lon });
	const vigentes = regiones.map((r) => r.rid);
	const sobrantes = db
		.select({ id: puntos.id })
		.from(puntos)
		.where(and(eq(puntos.enTelefono, true), notInArray(puntos.id, vigentes)))
		.all();
	if (regiones.length === 0 && sobrantes.length === 0) return [];

	db.update(puntos).set({ enTelefono: true }).where(inArray(puntos.id, vigentes)).run();

	const bajas = sobrantes.map(({ id }) => ({
		_type: 'waypoint',
		rid: id,
		desc: 'borrado',
		// coordenada imposible = quitar la región (así lo define OwnTracks)
		lat: -1000000,
		lon: -1000000,
		rad: 0,
		tst: 0
	}));
	const comandos: unknown[] = [
		{
			_type: 'cmd',
			action: 'setWaypoints',
			waypoints: { _type: 'waypoints', waypoints: [...bajas, ...regiones] }
		}
	];
	// pedir la lista real solo si algo cambió: así la PWA muestra la verdad y no
	// lo que se supone que OwnTracks aceptó
	const confirmadas = leerAjuste('regiones_confirmadas');
	if (!confirmadas || JSON.parse(confirmadas).firma !== firmaDe(regiones)) {
		comandos.push({ _type: 'cmd', action: 'waypoints' });
	}
	return comandos;
}
