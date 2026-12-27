import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { borrarPuntos, estadoTelefono, guardarPuntos, type PuntoEntrante } from '$lib/server/encuentros';

// La sesión se exige en hooks.server.ts para todo /api/*.

const MAX_PUNTOS = 2000;

function leerPunto(v: unknown): PuntoEntrante | null {
	if (typeof v !== 'object' || v === null) return null;
	const p = v as Record<string, unknown>;
	const { id, label, lat, lon, timestamp, avisar, mensaje } = p;
	if (typeof id !== 'string' || !id || id.length > 64) return null;
	if (typeof lat !== 'number' || !(Math.abs(lat) <= 90)) return null;
	if (typeof lon !== 'number' || !(Math.abs(lon) <= 180)) return null;
	if (typeof timestamp !== 'number' || !Number.isFinite(timestamp)) return null;
	return {
		id,
		label: (typeof label === 'string' && label.trim().slice(0, 120)) || 'Punto',
		lat,
		lon,
		marcadoEn: Math.trunc(timestamp),
		avisar: avisar !== false,
		mensaje: typeof mensaje === 'string' ? mensaje.trim().slice(0, 240) : ''
	};
}

/** La PWA manda TODOS sus puntos (se actualizan por id; los que falten NO se
 *  borran: otro navegador podría tener otros) y aparte los ids que borró. */
export const POST: RequestHandler = async ({ request }) => {
	const cuerpo = await request.json().catch(() => null);
	if (!Array.isArray(cuerpo?.puntos) || !Array.isArray(cuerpo?.borrados)) error(400, 'cuerpo inválido');
	if (cuerpo.puntos.length > MAX_PUNTOS || cuerpo.borrados.length > MAX_PUNTOS) error(413, 'demasiados');

	const borrados = cuerpo.borrados.filter((id: unknown): id is string => typeof id === 'string');
	const fuera = new Set(borrados);
	guardarPuntos(
		(cuerpo.puntos as unknown[])
			.map(leerPunto)
			.filter((p): p is PuntoEntrante => p !== null && !fuera.has(p.id))
	);
	borrarPuntos(borrados);
	return json(estadoTelefono());
};
