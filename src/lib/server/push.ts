import { eq } from 'drizzle-orm';
import { generateVAPIDKeys, sendNotification } from 'web-push';
import { db } from './db';
import { guardarAjuste, leerAjuste } from './db/ajustes-repo';
import { suscripciones } from './db/schema';

/** Lo que recibe el service worker (src/service-worker.ts) */
export interface Aviso {
	titulo: string;
	/** vacío = el service worker arma el texto con `marcadoEn` y la hora local */
	cuerpo: string;
	marcadoEn: number | null;
	tag: string;
}

/**
 * Llaves VAPID: identifican a este server ante Apple/Google. Se generan solas la
 * primera vez y viven en la base; si se pierden, basta con reactivar los avisos.
 */
function vapid(): { publicKey: string; privateKey: string } {
	const guardadas = leerAjuste('vapid');
	if (guardadas) return JSON.parse(guardadas);
	const nuevas = generateVAPIDKeys();
	guardarAjuste('vapid', JSON.stringify(nuevas));
	return nuevas;
}

export function llavePublica(): string {
	return vapid().publicKey;
}

export function suscribir(s: { endpoint: string; p256dh: string; auth: string }): void {
	db.insert(suscripciones)
		.values({ ...s, creadaEn: Date.now() })
		.onConflictDoUpdate({
			target: suscripciones.endpoint,
			set: { p256dh: s.p256dh, auth: s.auth }
		})
		.run();
}

export function desuscribir(endpoint: string): void {
	db.delete(suscripciones).where(eq(suscripciones.endpoint, endpoint)).run();
}

/** @returns a cuántos navegadores llegó */
export async function enviarAviso(aviso: Aviso): Promise<number> {
	const destinos = db.select().from(suscripciones).all();
	const { publicKey, privateKey } = vapid();
	const enviados = await Promise.all(
		destinos.map(async (d) => {
			try {
				await sendNotification(
					{ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } },
					JSON.stringify(aviso),
					{
						vapidDetails: { subject: 'https://coleccionador.live', publicKey, privateKey },
						urgency: 'high',
						// un "ya estuviste aquí" que llega horas después ya no sirve
						TTL: 15 * 60,
						timeout: 10_000
					}
				);
				return true;
			} catch (err) {
				const codigo = (err as { statusCode?: number }).statusCode;
				// 404/410: el navegador canceló la suscripción (o se desinstaló la PWA)
				if (codigo === 404 || codigo === 410) desuscribir(d.endpoint);
				else console.warn('[avisos] no se pudo enviar', codigo ?? (err as Error).message);
				return false;
			}
		})
	);
	return enviados.filter(Boolean).length;
}
