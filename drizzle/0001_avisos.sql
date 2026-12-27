CREATE TABLE `ajustes` (
	`clave` text PRIMARY KEY NOT NULL,
	`valor` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `puntos` (
	`id` text PRIMARY KEY NOT NULL,
	`label` text NOT NULL,
	`lat` real NOT NULL,
	`lon` real NOT NULL,
	`marcado_en` integer NOT NULL,
	`avisar` integer DEFAULT true NOT NULL,
	`mensaje` text DEFAULT '' NOT NULL,
	`dentro` integer,
	`creado_en` integer NOT NULL,
	`ultimo_aviso` integer,
	`en_telefono` integer DEFAULT false NOT NULL,
	`borrado` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE `suscripciones` (
	`endpoint` text PRIMARY KEY NOT NULL,
	`p256dh` text NOT NULL,
	`auth` text NOT NULL,
	`creada_en` integer NOT NULL
);
