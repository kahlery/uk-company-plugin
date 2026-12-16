<script>
	/** @type {{ variant?: 'filled' | 'outlined' | 'tonal' | 'brand', href?: string, title?: string, icon?: string, class?: string,
	 *   children?: import('svelte').Snippet, actions?: import('svelte').Snippet, [key: string]: any }} */
	let { variant = 'filled', href, title, icon, class: cls = '', children, actions, ...rest } = $props();
	import Icon from '../Icon.svelte';
	const classes = $derived(['card', variant !== 'filled' && variant, cls].filter(Boolean).join(' '));
</script>

{#snippet body()}
	{#if title}<h3 class="card-title">{#if icon}<Icon name={icon} />{/if}{title}</h3>{/if}
	{@render children?.()}
	{#if actions}<div class="card-actions">{@render actions()}</div>{/if}
{/snippet}

{#if href}
	<a {href} class={classes} {...rest}>{@render body()}</a>
{:else}
	<section class={classes} {...rest}>{@render body()}</section>
{/if}
