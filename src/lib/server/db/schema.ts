import { index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/**
 * Fixes de ubicación recibidos de OwnTracks (POST /location). Es el historial
 * "de fondo" del teléfono, independiente del tracking en vivo de la PWA.
 */
export const fixes = sqliteTable(
	'fixes',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		/** de topic owntracks/<user>/<device>, p.ej. "iphone" */
		device: text('device').notNull(),
		lat: real('lat').notNull(),
		lon: real('lon').notNull(),
		/** precisión en metros (acc de OwnTracks) */
		accuracy: real('accuracy'),
		altitude: real('altitude'),
		/** km/h según OwnTracks (vel) */
		velocity: real('velocity'),
		/** % de batería al momento del fix */
		battery: integer('battery'),
		/** momento del fix según el teléfono, unix SEGUNDOS (tst de OwnTracks) */
		tst: integer('tst').notNull(),
		/** momento de llegada al server, unix MILISEGUNDOS */
		receivedAt: integer('received_at').notNull(),
		/** payload completo por si luego interesan más campos (regiones, wifi, etc.) */
		raw: text('raw').notNull()
	},
	(t) => [
		// OwnTracks re-envía fixes encolados sin conexión: (device, tst) repetido = retry
		uniqueIndex('ux_fixes_device_tst').on(t.device, t.tst),
		index('ix_fixes_tst').on(t.tst)
	]
);

/**
 * Copia de los puntos marcados en la PWA (la fuente sigue siendo IndexedDB en el
 * teléfono). Existe para que los reencuentros funcionen con la app cerrada:
 * aquí se decide cuáles vigila OwnTracks y cuándo toca avisar.
 */
export const puntos = sqliteTable('puntos', {
	/** el mismo id de IndexedDB; también es el `rid` de la región en OwnTracks */
	id: text('id').primaryKey(),
	label: text('label').notNull(),
	lat: real('lat').notNull(),
	lon: real('lon').notNull(),
	/** cuándo se marcó, unix ms */
	marcadoEn: integer('marcado_en').notNull(),
	avisar: integer('avisar', { mode: 'boolean' }).notNull().default(true),
	/** texto propio del aviso; vacío = el de siempre */
	mensaje: text('mensaje').notNull().default(''),
	/** null = aún no se sabe si el teléfono está ahí */
	dentro: integer('dentro', { mode: 'boolean' }),
	/** cuándo llegó por primera vez al server, unix ms */
	creadoEn: integer('creado_en').notNull(),
	ultimoAviso: integer('ultimo_aviso'),
	/** se le mandó a OwnTracks o él confirmó tenerlo */
	enTelefono: integer('en_telefono', { mode: 'boolean' }).notNull().default(false),
	/** borrado en la PWA, pero falta que OwnTracks quite la región */
	borrado: integer('borrado', { mode: 'boolean' }).notNull().default(false)
});

/** Navegadores que aceptaron notificaciones (Web Push) */
export const suscripciones = sqliteTable('suscripciones', {
	endpoint: text('endpoint').primaryKey(),
	p256dh: text('p256dh').notNull(),
	auth: text('auth').notNull(),
	creadaEn: integer('creada_en').notNull()
});

/** Valores que genera el propio server (llaves VAPID, estado de OwnTracks) */
export const ajustes = sqliteTable('ajustes', {
	clave: text('clave').primaryKey(),
	valor: text('valor').notNull()
});
