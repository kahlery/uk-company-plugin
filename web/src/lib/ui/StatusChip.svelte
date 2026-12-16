<script>
	// Where a piece of knowledge is read from: this computer (via `ukco local`) or the cloud workspace.
	import Chip from './Chip.svelte';
	/** @type {{ where: 'local' | 'cloud', small?: boolean }} */
	let { where, small = false } = $props();
</script>

{#if where === 'local'}
	<Chip tone="local" icon="computer" {small}>From this computer</Chip>
{:else}
	<Chip tone="cloud" icon="cloud_done" {small}>In your workspace</Chip>
{/if}
