<script>
	// One clear header per page: a tinted band in the area's colour with its icon, the title, a one-line purpose and
	// the page's actions (at most one filled button). `meta` is a row of chips under the purpose.
	import Icon from '../Icon.svelte';
	/** @type {{ title: string, icon: string, area?: string, lede?: string, eyebrow?: string, titleSnippet?: import('svelte').Snippet,
	 *   meta?: import('svelte').Snippet, actions?: import('svelte').Snippet, children?: import('svelte').Snippet }} */
	let { title, icon, area, lede, eyebrow, titleSnippet, meta, actions, children } = $props();
</script>

<header class="page-band" data-area={area}>
	<span class="band-icon" aria-hidden="true"><Icon name={icon} filled /></span>
	<div class="band-text">
		{#if eyebrow}<span class="band-eyebrow">{eyebrow}</span>{/if}
		<h1>{#if titleSnippet}{@render titleSnippet()}{:else}{title}{/if}</h1>
		{#if lede}<p class="band-lede">{lede}</p>{/if}
		{#if meta}<div class="band-meta">{@render meta()}</div>{/if}
		{@render children?.()}
	</div>
	{#if actions}<div class="band-actions">{@render actions()}</div>{/if}
</header>
