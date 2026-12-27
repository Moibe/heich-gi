import { points } from './points.svelte';

/**
 * Avisos de reencuentro con la app cerrada: sube los puntos al server (que se los
 * pasa a OwnTracks) y registra este teléfono para recibir notificaciones.
 */
const BORRADOS_KEY = 'heich-gi:borrados-por-avisar';

type EstadoPush =
	| 'cargando'
	/** iPhone en Safari: las notificaciones solo existen con la app en la pantalla de inicio */
	| 'falta-instalar'
	| 'no-soportado'
	| 'bloqueado'
	| 'apagado'
	| 'encendido';

function leerBorrados(): string[] {
	try {
		const v: unknown = JSON.parse(localStorage.getItem(BORRADOS_KEY) ?? '[]');
		return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
	} catch {
		return [];
	}
}

function guardarBorrados(ids: string[]): void {
	try {
		localStorage.setItem(BORRADOS_KEY, JSON.stringify(ids));
	} catch {
		// sin localStorage: el punto borrado seguiría avisando hasta el próximo borrado
	}
}

function bytesDe(base64url: string): Uint8Array<ArrayBuffer> {
	const b = atob(base64url.replace(/-/g, '+').replace(/_/g, '/'));
	return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

function enviar(ruta: string, metodo: string, cuerpo?: unknown): Promise<Response> {
	return fetch(ruta, {
		method: metodo,
		headers: { 'content-type': 'application/json' },
		body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo)
	});
}

class AvisosStore {
	/** null = aún no se sabe */
	sesion = $state<boolean | null>(null);
	push = $state<EstadoPush>('cargando');
	ocupado = $state(false);
	mensaje = $state<string | null>(null);
	/** la última subida de puntos falló (sin señal o server caído) */
	sinSubir = $state(false);
	/** ids que OwnTracks confirmó estar vigilando */
	vigilados = $state<string[]>([]);
	/** null = OwnTracks nunca ha contestado qué lugares tiene */
	confirmadoEn = $state<number | null>(null);

	conAviso = $derived(points.points.filter((p) => p.avisar).length);

	#subiendo = false;
	#otraVez = false;
	#iniciado = false;

	iniciar(sesion: boolean): void {
		this.sesion = sesion;
		if (!this.#iniciado) {
			this.#iniciado = true;
			points.alCambiar = (borrado) => {
				if (borrado) guardarBorrados([...leerBorrados(), borrado]);
				void this.subir();
			};
			// al volver a la app: refrescar qué confirmó OwnTracks y reintentar lo pendiente
			document.addEventListener('visibilitychange', () => {
				if (document.visibilityState === 'visible') void this.subir();
			});
		}
		void this.subir();
		void this.#revisarPush();
	}

	/** Coalescido: varios cambios seguidos se funden en la siguiente subida */
	async subir(): Promise<void> {
		if (!this.sesion || !points.ready) return;
		if (this.#subiendo) {
			this.#otraVez = true;
			return;
		}
		this.#subiendo = true;
		try {
			do {
				this.#otraVez = false;
				const borrados = leerBorrados();
				const res = await enviar('/api/puntos', 'POST', {
					puntos: points.points.map(({ id, label, lat, lon, timestamp, avisar, mensaje }) => ({
						id,
						label,
						lat,
						lon,
						timestamp,
						avisar,
						mensaje
					})),
					borrados
				});
				if (res.status === 401) {
					this.sesion = false;
					return;
				}
				if (!res.ok) throw new Error(`HTTP ${res.status}`);
				guardarBorrados(leerBorrados().filter((id) => !borrados.includes(id)));
				const estado = await res.json();
				this.vigilados = estado.vigilados;
				this.confirmadoEn = estado.confirmadoEn;
				this.sinSubir = false;
			} while (this.#otraVez);
		} catch {
			this.sinSubir = true;
		} finally {
			this.#subiendo = false;
		}
	}

	async #revisarPush(): Promise<void> {
		if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
			const esIOS = /iPhone|iPad/.test(navigator.userAgent);
			const instalada = window.matchMedia('(display-mode: standalone)').matches;
			this.push = esIOS && !instalada ? 'falta-instalar' : 'no-soportado';
			return;
		}
		if (Notification.permission === 'denied') {
			this.push = 'bloqueado';
			return;
		}
		this.push = 'apagado';
		const reg = await navigator.serviceWorker.getRegistration();
		const sub = await reg?.pushManager.getSubscription();
		if (!sub) return;
		this.push = 'encendido';
		// re-registrar al abrir: repone la suscripción si el server la perdió
		if (this.sesion) void enviar('/api/avisos', 'POST', sub.toJSON()).catch(() => {});
	}

	async encender(): Promise<void> {
		if (this.ocupado) return;
		this.ocupado = true;
		this.mensaje = null;
		try {
			// lo primero: iOS solo deja preguntar como respuesta directa al toque
			const permiso = await Notification.requestPermission();
			if (permiso !== 'granted') {
				this.push = permiso === 'denied' ? 'bloqueado' : 'apagado';
				return;
			}
			const reg = await navigator.serviceWorker.ready;
			const res = await fetch('/api/avisos');
			if (res.status === 401) {
				this.sesion = false;
				return;
			}
			const { llave } = await res.json();
			const vieja = await reg.pushManager.getSubscription();
			await vieja?.unsubscribe(); // pudo quedar atada a otra llave del server
			const sub = await reg.pushManager.subscribe({
				userVisibleOnly: true,
				applicationServerKey: bytesDe(llave)
			});
			const alta = await enviar('/api/avisos', 'POST', sub.toJSON());
			if (!alta.ok) throw new Error(`HTTP ${alta.status}`);
			this.push = 'encendido';
			void this.subir();
		} catch (err) {
			console.warn('[avisos]', err);
			this.mensaje = '⚠️ No se pudieron activar. Revisa tu conexión e intenta de nuevo.';
		} finally {
			this.ocupado = false;
		}
	}

	async apagar(): Promise<void> {
		if (this.ocupado) return;
		this.ocupado = true;
		this.mensaje = null;
		try {
			const reg = await navigator.serviceWorker.getRegistration();
			const sub = await reg?.pushManager.getSubscription();
			if (sub) {
				await enviar('/api/avisos', 'DELETE', { endpoint: sub.endpoint }).catch(() => {});
				await sub.unsubscribe();
			}
			this.push = 'apagado';
		} finally {
			this.ocupado = false;
		}
	}

	async probar(): Promise<void> {
		if (this.ocupado) return;
		this.ocupado = true;
		this.mensaje = null;
		try {
			const res = await enviar('/api/avisos/prueba', 'POST');
			const { enviados } = await res.json();
			this.mensaje = enviados
				? '📨 Enviada: debe aparecer en unos segundos.'
				: '⚠️ No salió. Desactiva los avisos y vuelve a activarlos.';
		} catch {
			this.mensaje = '⚠️ Sin conexión con el servidor.';
		} finally {
			this.ocupado = false;
		}
	}
}

export const avisos = new AvisosStore();
