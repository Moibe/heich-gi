import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';

/**
 * Sesión del dueño en el navegador. Una sola persona usa la app, así que no hay
 * cuentas: se entra con la MISMA contraseña del receptor (OWNTRACKS_PASS).
 * La cookie es `expira.firma`, firmada con una clave derivada de esa contraseña:
 * al rotarla, todas las sesiones abiertas dejan de valer solas.
 */
export const COOKIE = 'heich_sesion';
const DURACION_S = 180 * 24 * 60 * 60;

function clave(): Buffer | null {
	const pass = env.OWNTRACKS_PASS;
	return pass ? createHash('sha256').update(`heich-gi|sesion|${pass}`).digest() : null;
}

function firma(expira: string, k: Buffer): Buffer {
	return createHmac('sha256', k).update(expira).digest();
}

export function sesionValida(cookies: Cookies): boolean {
	const k = clave();
	const [expira, mac, sobra] = (cookies.get(COOKIE) ?? '').split('.');
	if (!k || !expira || !mac || sobra !== undefined || !/^\d+$/.test(expira)) return false;
	if (Number(expira) * 1000 < Date.now()) return false;
	const recibida = Buffer.from(mac, 'base64url');
	const buena = firma(expira, k);
	return recibida.length === buena.length && timingSafeEqual(recibida, buena);
}

export function abrirSesion(cookies: Cookies, secure: boolean): void {
	const k = clave();
	if (!k) throw new Error('OWNTRACKS_PASS sin configurar');
	const expira = String(Math.floor(Date.now() / 1000) + DURACION_S);
	cookies.set(COOKIE, `${expira}.${firma(expira, k).toString('base64url')}`, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure,
		maxAge: DURACION_S
	});
}

export function cerrarSesion(cookies: Cookies): void {
	cookies.delete(COOKIE, { path: '/' });
}

export function claveCorrecta(intento: string): boolean {
	const pass = env.OWNTRACKS_PASS;
	if (!pass) return false;
	const h = (v: string) => createHash('sha256').update(v).digest();
	return timingSafeEqual(h(intento), h(pass));
}

// Freno a quien pruebe contraseñas a ciegas: 8 fallos por IP cada 15 minutos.
// En memoria basta: es un solo proceso y reiniciarlo solo perdona intentos.
const VENTANA_MS = 15 * 60 * 1000;
const MAX_FALLOS = 8;
const fallos = new Map<string, number[]>();

export function bloqueado(ip: string): boolean {
	const recientes = (fallos.get(ip) ?? []).filter((t) => Date.now() - t < VENTANA_MS);
	if (recientes.length) fallos.set(ip, recientes);
	else fallos.delete(ip);
	return recientes.length >= MAX_FALLOS;
}

export function anotarFallo(ip: string): void {
	if (fallos.size > 5000) fallos.clear();
	fallos.set(ip, [...(fallos.get(ip) ?? []), Date.now()]);
}

export function olvidarFallos(ip: string): void {
	fallos.delete(ip);
}
