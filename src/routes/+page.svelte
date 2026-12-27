<script lang="ts">
	import AvisosPanel from '$lib/ui/AvisosPanel.svelte';
	import MarkPanel from '$lib/ui/MarkPanel.svelte';
	import PointsList from '$lib/ui/PointsList.svelte';
	import TrackingPanel from '$lib/ui/TrackingPanel.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<svelte:head>
	<title>heich-gi</title>
</svelte:head>

<div class="stack">
	<TrackingPanel />
	<MarkPanel />
	<AvisosPanel sesion={data.sesion} />
	<PointsList />
</div>

<style>
	.stack {
		display: flex;
		flex-direction: column;
		gap: 1.2rem;
		margin-top: 1.5rem;
	}
</style>
