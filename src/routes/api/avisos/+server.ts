import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { desuscribir, llavePublica, suscribir } from '$lib/server/push';

export const GET: RequestHandler = () => json({ llave: llavePublica() });

export const POST: RequestHandler = async ({ request }) => {
	const s = await request.json().catch(() => null);
	const { p256dh, auth } = s?.keys ?? {};
	if (typeof s?.endpoint !== 'string' || !s.endpoint.startsWith('https://')) error(400, 'suscripción inválida');
	if (typeof p256dh !== 'string' || typeof auth !== 'string') error(400, 'suscripción inválida');
	suscribir({ endpoint: s.endpoint, p256dh, auth });
	return json({ ok: true });
};

export const DELETE: RequestHandler = async ({ request }) => {
	const s = await request.json().catch(() => null);
	if (typeof s?.endpoint === 'string') desuscribir(s.endpoint);
	return json({ ok: true });
};
