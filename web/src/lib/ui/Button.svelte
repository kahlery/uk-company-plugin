<script>
	// M3 button: filled (default), tonal, outlined, text or danger. A link when `href` is set, otherwise a <button>.
	import Icon from '../Icon.svelte';
	/** @type {{ variant?: 'filled' | 'tonal' | 'outlined' | 'text' | 'danger', href?: string, icon?: string, trailingIcon?: string,
	 *   size?: 'small' | 'medium' | 'large', full?: boolean, class?: string, children?: import('svelte').Snippet, [key: string]: any }} */
	let { variant = 'filled', href, icon, trailingIcon, size = 'medium', full = false, class: cls = '', children, ...rest } = $props();
	const classes = $derived(
		['button', variant !== 'filled' && variant, size === 'small' && 'small', size === 'large' && 'start', full && 'full', cls].filter(Boolean).join(' ')
	);
</script>

{#if href}
	<a {href} class={classes} {...rest}>{#if icon}<Icon name={icon} />{/if}{@render children?.()}{#if trailingIcon}<Icon name={trailingIcon} />{/if}</a>
{:else}
	<button class={classes} {...rest}>{#if icon}<Icon name={icon} />{/if}{@render children?.()}{#if trailingIcon}<Icon name={trailingIcon} />{/if}</button>
{/if}
