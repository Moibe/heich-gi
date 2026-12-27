import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { recentFixes } from '$lib/server/db/fixes-repo';

const HISTORY_LIMIT = 150;

export const load: PageServerLoad = ({ locals }) => {
	// segunda llave además de hooks.server.ts: esta página ya fue pública una vez
	if (!locals.sesion) redirect(303, '/entrar?a=/historial');
	return { fixes: recentFixes(HISTORY_LIMIT) };
};
