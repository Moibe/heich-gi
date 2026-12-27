<script lang="ts">
	import { formatDate } from '$lib/domain/format/dates';
	import { avisos } from '$lib/stores/avisos.svelte';

	let { sesion }: { sesion: boolean } = $props();

	$effect(() => avisos.iniciar(sesion));

	const MAX_VIGILADOS = 18;
	const esperados = $derived(Math.min(avisos.conAviso, MAX_VIGILADOS));
	const listo = $derived(avisos.vigilados.length > 0 && avisos.vigilados.length >= esperados);
</script>

<section class="panel">
	<div class="top">
		<span class="title">🔔 Avisos al regresar</span>
		{#if avisos.sesion && avisos.push === 'encendido'}
			<span class="estado">Activados</span>
		{/if}
	</div>

	{#if avisos.sesion === false}
		<p class="nota">
			Te avisa cuando regreses a un lugar marcado, aunque la app esté cerrada. Entra para activarlo.
		</p>
		<a class="principal" href="/entrar">Entrar</a>
	{:else if avisos.sesion}
		{#if avisos.push === 'falta-instalar'}
			<p class="nota">
				En iPhone solo funciona con la app instalada: en Safari toca <strong>Compartir</strong> →
				<strong>Agregar a inicio</strong> y ábrela desde ese icono.
			</p>
		{:else if avisos.push === 'no-soportado'}
			<p class="nota">Este navegador no puede recibir notificaciones.</p>
		{:else if avisos.push === 'bloqueado'}
			<p class="nota">
				Las notificaciones están bloqueadas. Actívalas en Ajustes → Notificaciones → heich-gi.
			</p>
		{:else if avisos.push === 'apagado'}
			<p class="nota">Recibe una notificación cuando regreses a un lugar marcado, con la app cerrada.</p>
			<button class="principal" disabled={avisos.ocupado} onclick={() => avisos.encender()}>
				{avisos.ocupado ? 'Activando…' : 'Activar avisos'}
			</button>
		{:else if avisos.push === 'encendido'}
			<div class="acciones">
				<button disabled={avisos.ocupado} onclick={() => avisos.probar()}>Probar</button>
				<button disabled={avisos.ocupado} onclick={() => avisos.apagar()}>Desactivar</button>
			</div>
		{/if}

		{#if avisos.mensaje}
			<p class="nota" role="status">{avisos.mensaje}</p>
		{/if}

		{#if avisos.sinSubir}
			<p class="alerta">⚠️ Tus últimos cambios no se han subido. Se reintenta al volver a abrir la app.</p>
		{/if}

		{#if avisos.conAviso > 0}
			<p class="nota">
				{#if listo}
					📡 OwnTracks vigila {avisos.vigilados.length} de tus {avisos.conAviso} lugares{avisos.conAviso >
					MAX_VIGILADOS
						? ' (los más cercanos a ti)'
						: ''}.
				{:else}
					⏳ OwnTracks vigila {avisos.vigilados.length} de {esperados}. Abre OwnTracks y manda tu
					ubicación para ponerlo al día.
				{/if}
				{#if avisos.confirmadoEn}
					<span class="fecha">Confirmado {formatDate(avisos.confirmadoEn)}</span>
				{/if}
			</p>
			{#if !listo}
				<details>
					<summary>¿No avanza? Revisa OwnTracks</summary>
					<ol>
						<li>En OwnTracks: <strong>ⓘ → Settings → Remote Control</strong>.</li>
						<li>En <strong>From Endpoint</strong> enciende <strong>cmd</strong> y <strong>remoteConfiguration</strong>.</li>
						<li>El modo debe ser <strong>Significant</strong>, <strong>Manual</strong> o <strong>Move</strong> (no Quiet).</li>
						<li>Vuelve al mapa y manda tu ubicación.</li>
					</ol>
				</details>
			{/if}
		{/if}
	{/if}
</section>

<style>
	.panel {
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
		padding: 1.2rem 1.5rem;
		border-radius: 16px;
		background: var(--glass-bg);
		border: 1px solid var(--glass-border);
		backdrop-filter: blur(14px);
		-webkit-backdrop-filter: blur(14px);
		box-shadow: 0 8px 32px rgba(0, 0, 0, 0.25);
	}

	.top {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 0.5rem;
	}

	.title {
		font-size: 0.9rem;
		font-weight: 600;
	}

	.estado {
		padding: 0.1rem 0.6rem;
		border-radius: 999px;
		font-size: 0.75rem;
		font-weight: 600;
		color: var(--accent);
		border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
	}

	.nota,
	.alerta {
		margin: 0;
		font-size: 0.85rem;
		line-height: 1.45;
		color: var(--text-dim);
	}

	.nota strong,
	li strong {
		color: var(--text);
	}

	.alerta {
		color: var(--warn);
	}

	.fecha {
		display: block;
		font-size: 0.75rem;
	}

	.principal {
		padding: 0.8rem 1.2rem;
		border-radius: 12px;
		border: none;
		font-size: 1rem;
		font-weight: 700;
		text-align: center;
		text-decoration: none;
		cursor: pointer;
		color: #06131f;
		background: var(--accent);
	}

	.acciones {
		display: flex;
		gap: 0.7rem;
	}

	.acciones button {
		flex: 1;
		padding: 0.65rem 1rem;
		border-radius: 12px;
		border: 1px solid var(--glass-border);
		background: var(--glass-bg);
		color: var(--text);
		font-size: 0.9rem;
		font-weight: 600;
		cursor: pointer;
	}

	button:disabled {
		opacity: 0.6;
	}

	summary {
		font-size: 0.85rem;
		color: var(--accent);
		cursor: pointer;
	}

	ol {
		margin: 0.6rem 0 0;
		padding-left: 1.2rem;
		font-size: 0.85rem;
		line-height: 1.55;
		color: var(--text-dim);
	}
</style>
