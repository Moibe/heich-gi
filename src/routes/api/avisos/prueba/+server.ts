import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { enviarAviso } from '$lib/server/push';

export const POST: RequestHandler = async () => {
	const enviados = await enviarAviso({
		titulo: '📍 Así se verán tus avisos',
		cuerpo: 'Te llegará uno como este cuando regreses a un lugar marcado.',
		marcadoEn: null,
		tag: 'prueba'
	});
	return json({ enviados });
};
