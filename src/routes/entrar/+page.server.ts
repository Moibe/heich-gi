import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import {
	abrirSesion,
	anotarFallo,
	bloqueado,
	claveCorrecta,
	olvidarFallos
} from '$lib/server/session';

/** solo rutas de esta app: `//otro.com` o `/\otro.com` sacarían de aquí */
function destino(url: URL): string {
	const a = url.searchParams.get('a') ?? '/';
	return /^\/[a-z]*$/.test(a) ? a : '/';
}

export const load: PageServerLoad = ({ locals, url }) => {
	if (locals.sesion) redirect(303, destino(url));
};

export const actions: Actions = {
	default: async ({ request, cookies, url, getClientAddress }) => {
		// nginx siempre pone X-Real-IP; sin nginx (dev) vale la del socket
		const ip = request.headers.get('x-real-ip') ?? getClientAddress();
		if (bloqueado(ip)) {
			return fail(429, { error: 'Demasiados intentos. Espera 15 minutos y vuelve a probar.' });
		}
		const datos = await request.formData();
		if (!claveCorrecta(String(datos.get('clave') ?? ''))) {
			anotarFallo(ip);
			return fail(401, { error: 'Esa no es la contraseña.' });
		}
		olvidarFallos(ip);
		abrirSesion(cookies, url.protocol === 'https:');
		redirect(303, destino(url));
	}
};
