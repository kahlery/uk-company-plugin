<script>
	// Short confirmation after a form action ("Invite revoked"). Announced politely; hides after a few seconds once
	// JavaScript runs, or with its close button. Errors are not snackbars: they stay on the page as an error summary.
	import { onMount } from 'svelte';
	import Icon from '../Icon.svelte';
	/** @type {{ message?: string | null, key?: unknown }} */
	let { message = null, key } = $props();
	let hidden = $state(false);
	let mounted = $state(false);
	onMount(() => (mounted = true));
	$effect(() => {
		key; message;
		hidden = false;
		if (!mounted || !message) return;
		const t = setTimeout(() => (hidden = true), 6000);
		return () => clearTimeout(t);
	});
</script>

<div class="visually-hidden" role="status" aria-live="polite">{message && !hidden ? message : ''}</div>
{#if message && !hidden}
	<div class="snackbar" aria-hidden="true">
		<span class="text">{message}</span>
		{#if mounted}<button type="button" class="icon-button" tabindex="-1" onclick={() => (hidden = true)}><Icon name="close" size={20} /><span class="visually-hidden">Dismiss</span></button>{/if}
	</div>
{/if}
