import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '$lib/server/db';
import { fixes } from '$lib/server/db/schema';
import { requireBasicAuth } from '$lib/server/basic-auth';
import { alCruzar, alListarRegiones, alMoverse, comandosPara } from '$lib/server/encuentros';

/**
 * Receptor de OwnTracks en modo HTTP. La app manda cada fix como POST JSON
 * (_type: "location") con Basic auth, y espera de vuelta un array JSON. Ahí van
 * los comandos que le dicen qué puntos vigilar (ver $lib/server/encuentros).
 */

function num(v: unknown): number | null {
	return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function int(v: unknown): number | null {
	const n = num(v);
	return n === null ? null : Math.trunc(n);
}

/** de "owntracks/<user>/<device>" extrae el device; tid como fallback */
function deviceOf(payload: Record<string, unknown>): string {
	if (typeof payload.topic === 'string') {
		const part = payload.topic.split('/')[2];
		if (part) return part;
	}
	if (typeof payload.tid === 'string' && payload.tid) return payload.tid;
	return 'desconocido';
}

/** Los avisos son un extra: si fallan, el fix ya quedó guardado y OwnTracks debe
 *  recibir su 200, o se quedaría reintentando el mismo mensaje */
function sinTronar<T>(fn: () => T): T | undefined {
	try {
		return fn();
	} catch (err) {
		console.error('[encuentros]', err);
		return undefined;
	}
}

export const POST: RequestHandler = async ({ request }) => {
	const denied = requireBasicAuth(request);
	if (denied) return denied;

	let payload: Record<string, unknown>;
	try {
		payload = await request.json();
	} catch {
		return new Response('JSON inválido', { status: 400 });
	}

	if (payload?._type === 'transition') {
		// tst es de la posición, que puede ser vieja; created_at (si viene) es del cruce
		const momento = int(payload.created_at) ?? int(payload.tst) ?? Math.floor(Date.now() / 1000);
		sinTronar(() => alCruzar(payload.rid, payload.event, momento));
		return json([]);
	}
	if (payload?._type === 'waypoints') {
		sinTronar(() => alListarRegiones(payload.waypoints));
		return json([]);
	}

	// OwnTracks también manda _type status/waypoint/etc.: se aceptan y se
	// ignoran (un 4xx la dejaría reintentando ese mensaje para siempre)
	if (payload?._type !== 'location') return json([]);

	const lat = num(payload.lat);
	const lon = num(payload.lon);
	if (lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
		console.warn('[owntracks] location sin lat/lon válidos, ignorado', payload);
		return json([]);
	}

	const tst = int(payload.tst) ?? Math.floor(Date.now() / 1000);
	db.insert(fixes)
		.values({
			device: deviceOf(payload),
			lat,
			lon,
			accuracy: num(payload.acc),
			altitude: num(payload.alt),
			velocity: num(payload.vel),
			battery: int(payload.batt),
			tst,
			receivedAt: Date.now(),
			raw: JSON.stringify(payload)
		})
		// (device, tst) repetido = re-envío de la cola offline de OwnTracks
		.onConflictDoNothing()
		.run();

	return json(
		sinTronar(() => {
			alMoverse(lat, lon, num(payload.acc), tst);
			return comandosPara(lat, lon);
		}) ?? []
	);
};
