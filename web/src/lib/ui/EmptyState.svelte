<script>
	import Icon from '../Icon.svelte';
	/** @type {{ icon?: string, title: string, level?: 2 | 3, compact?: boolean, children?: import('svelte').Snippet, actions?: import('svelte').Snippet }} */
	let { icon = 'info', title, level = 2, compact = false, children, actions } = $props();
</script>

<div class="empty" class:compact>
	<span class="empty-icon"><Icon name={icon} /></span>
	{#if level === 2}<h2>{title}</h2>{:else}<h3>{title}</h3>{/if}
	{#if children}<div class="body">{@render children()}</div>{/if}
	{#if actions}<div class="button-group">{@render actions()}</div>{/if}
</div>
