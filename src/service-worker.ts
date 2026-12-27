/// <reference types="@sveltejs/kit" />
/// <reference lib="webworker" />

// Solo notificaciones. A propósito NO intercepta peticiones ni guarda nada en
// caché: así un deploy nuevo se ve de inmediato y el historial nunca queda en disco.
const sw = globalThis as unknown as ServiceWorkerGlobalScope;

sw.addEventListener('install', () => void sw.skipWaiting());
sw.addEventListener('activate', (e) => e.waitUntil(sw.clients.claim()));

interface Aviso {
	titulo: string;
	cuerpo: string;
	marcadoEn: number | null;
	tag: string;
}

sw.addEventListener('push', (e) => {
	let a: Partial<Aviso> = {};
	try {
		a = e.data?.json() ?? {};
	} catch {
		// iOS cancela la suscripción si un push no muestra nada: siempre se muestra algo
	}
	const fecha = a.marcadoEn
		? new Date(a.marcadoEn).toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' })
		: null;
	e.waitUntil(
		sw.registration.showNotification(a.titulo || '📍 heich-gi', {
			body: a.cuerpo || (fecha ? `Ya habías estado aquí: lo marcaste el ${fecha}.` : 'Regresaste a un lugar marcado.'),
			tag: a.tag,
			icon: '/icons/icon-192.png',
			badge: '/icons/icon-192.png'
		})
	);
});

sw.addEventListener('notificationclick', (e) => {
	e.notification.close();
	e.waitUntil(
		(async () => {
			const abiertas = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true });
			if (abiertas[0]) await abiertas[0].focus();
			else await sw.clients.openWindow('/');
		})()
	);
});
