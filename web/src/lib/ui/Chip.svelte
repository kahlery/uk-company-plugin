<script>
	// Status chip. Tones: neutral, success, error (errors only), cloud ("In your workspace"), local ("From this computer").
	import Icon from '../Icon.svelte';
	/** @type {{ tone?: 'default' | 'neutral' | 'success' | 'warning' | 'info' | 'area' | 'error' | 'cloud' | 'local' | 'outlined' | 'primary', icon?: string, small?: boolean, class?: string, children?: import('svelte').Snippet }} */
	let { tone = 'default', icon, small = false, class: cls = '', children } = $props();
</script>

<span class="chip {tone !== 'default' ? tone : ''} {small ? 'small' : ''} {cls}">{#if icon}<Icon name={icon} size={small ? 16 : 18} />{/if}{@render children?.()}</span>
