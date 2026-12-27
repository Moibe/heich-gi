import { eq } from 'drizzle-orm';
import { db } from './index';
import { ajustes } from './schema';

export function leerAjuste(clave: string): string | null {
	return db.select().from(ajustes).where(eq(ajustes.clave, clave)).get()?.valor ?? null;
}

export function guardarAjuste(clave: string, valor: string): void {
	db.insert(ajustes)
		.values({ clave, valor })
		.onConflictDoUpdate({ target: ajustes.clave, set: { valor } })
		.run();
}
