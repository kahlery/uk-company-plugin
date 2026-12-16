<script>
	// Two panes on wide screens: a list (companies or files) on the left, the document on the right. On phones one pane
	// at a time: with `docOpen` the list is hidden and the document shows a back link instead.
	// `sideLast`: on phones, show the list after the content (a company overview, then its files).
	/** @type {{ docOpen?: boolean, sideLast?: boolean, label?: string, side: import('svelte').Snippet, children: import('svelte').Snippet }} */
	let { docOpen = false, sideLast = false, label = 'Files', side, children } = $props();
</script>

<div class="kb" class:doc-open={docOpen} class:list-first={sideLast}>
	<nav class="kb-side" aria-label={label}>{@render side()}</nav>
	<div class="kb-main">{@render children()}</div>
</div>
