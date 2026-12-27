import { redirect, type Handle } from '@sveltejs/kit';
import { sesionValida } from '$lib/server/session';

// Todo lo que muestra ubicaciones o configura avisos exige sesión. `/location`
// queda fuera a propósito: OwnTracks entra ahí con Basic auth propio.
const PAGINAS = ['/historial'];
const API = '/api/';

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.sesion = sesionValida(event.cookies);
	// el id de la ruta y no url.pathname: `/%68istorial` llega a la misma página
	// y como texto no se parecería a `/historial`
	const ruta = event.route.id ?? '';

	if (!event.locals.sesion) {
		if (ruta.startsWith(API)) {
			return new Response('{"error":"sin sesión"}', {
				status: 401,
				headers: { 'content-type': 'application/json' }
			});
		}
		if (PAGINAS.some((p) => ruta === p || ruta.startsWith(`${p}/`))) {
			redirect(303, `/entrar?a=${encodeURIComponent(ruta)}`);
		}
	}

	const res = await resolve(event);
	// nada con ubicaciones debe quedarse en caches intermedios
	if (event.locals.sesion || ruta.startsWith('/location')) {
		res.headers.set('cache-control', 'private, no-store');
	}
	return res;
};
