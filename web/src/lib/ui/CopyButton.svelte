<script>
	// Copies text to the clipboard and says so (also to screen readers). Hidden until JavaScript runs, since it needs it.
	import { onMount } from 'svelte';
	import Icon from '../Icon.svelte';
	/** @type {{ text: string, label?: string, variant?: 'icon' | 'tonal' | 'outlined' | 'text' | 'filled', copiedLabel?: string }} */
	let { text, label = 'Copy', variant = 'icon', copiedLabel = 'Copied' } = $props();
	let ready = $state(false);
	let copied = $state(false);
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let timer;
	onMount(() => {
		ready = true;
		return () => clearTimeout(timer);
	});
	async function copy() {
		try {
			await navigator.clipboard.writeText(text);
			copied = true;
			clearTimeout(timer);
			timer = setTimeout(() => (copied = false), 2500);
		} catch {
			copied = false;
		}
	}
</script>

{#if ready}
	{#if variant === 'icon'}
		<button type="button" class="icon-button copy" onclick={copy} title={copied ? copiedLabel : label}>
			<Icon name={copied ? 'check' : 'content_copy'} size={20} /><span class="visually-hidden">{copied ? copiedLabel : label}</span>
		</button>
	{:else}
		<button type="button" class="button {variant === 'filled' ? '' : variant} copy" onclick={copy}><Icon name={copied ? 'check' : 'content_copy'} />{copied ? copiedLabel : label}</button>
	{/if}
	<span class="visually-hidden" role="status">{copied ? copiedLabel : ''}</span>
{/if}
