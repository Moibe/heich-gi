<script lang="ts">
	import { enhance } from '$app/forms';
	import type { ActionData } from './$types';

	let { form }: { form: ActionData } = $props();
	let enviando = $state(false);
</script>

<svelte:head>
	<title>heich-gi · Entrar</title>
</svelte:head>

<form
	method="POST"
	class="panel"
	use:enhance={() => {
		enviando = true;
		return async ({ update }) => {
			await update();
			enviando = false;
		};
	}}
>
	<span class="title">🔒 Solo para ti</span>
	<p class="nota">Tu historial y tus avisos están guardados con la misma contraseña que usas en OwnTracks.</p>
	<!-- el usuario oculto ayuda al llavero del teléfono a guardar la contraseña -->
	<input type="text" name="usuario" value="heich-gi" autocomplete="username" hidden />
	<input
		class="campo"
		type="password"
		name="clave"
		aria-label="Contraseña"
		placeholder="Contraseña"
		autocomplete="current-password"
		autocapitalize="none"
		required
	/>
	{#if form?.error}
		<p class="error" role="alert">⚠️ {form.error}</p>
	{/if}
	<button class="entrar" disabled={enviando}>{enviando ? 'Entrando…' : 'Entrar'}</button>
</form>

<style>
	.panel {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		margin-top: 1.5rem;
		padding: 1.5rem;
		border-radius: 16px;
		background: var(--glass-bg);
		border: 1px solid var(--glass-border);
		backdrop-filter: blur(14px);
		-webkit-backdrop-filter: blur(14px);
		box-shadow: 0 8px 32px rgba(0, 0, 0, 0.25);
	}

	.title {
		font-size: 0.95rem;
		font-weight: 600;
	}

	.nota {
		margin: 0;
		font-size: 0.85rem;
		line-height: 1.45;
		color: var(--text-dim);
	}

	.campo {
		padding: 0.85rem 1rem;
		border-radius: 12px;
		border: 1px solid var(--glass-border);
		background: rgba(255, 255, 255, 0.04);
		color: var(--text);
		/* 16px o más: con menos, iOS hace zoom al enfocar el campo */
		font-size: 1rem;
	}

	.campo:focus {
		outline: 1px solid var(--accent);
	}

	.error {
		margin: 0;
		font-size: 0.85rem;
		color: var(--warn);
	}

	.entrar {
		padding: 0.9rem 1.5rem;
		border-radius: 12px;
		border: none;
		font-size: 1.05rem;
		font-weight: 700;
		cursor: pointer;
		color: #06131f;
		background: var(--accent);
	}

	.entrar:disabled {
		opacity: 0.6;
	}
</style>
