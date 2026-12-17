<script>
	// The tile in front of a Drive document: a coloured icon by kind (PDF, image, spreadsheet, ...).
	import Icon from '../Icon.svelte';
	/** @type {{ kind: string, size?: number }} */
	let { kind, size = 40 } = $props();
	/** @type {Record<string, string>} */
	const ICONS = { pdf: 'picture_as_pdf', image: 'image', sheet: 'table_chart', doc: 'article', text: 'description', mail: 'mail', archive: 'folder_open', other: 'draft' };
</script>

<span class="file-icon k-{kind}" style="--s: {size}px" aria-hidden="true"><Icon name={ICONS[kind] ?? 'draft'} size={Math.round(size * 0.55)} /></span>

<style>
	.file-icon {
		display: grid; place-items: center; flex: none; width: var(--s); height: var(--s);
		border-radius: var(--md-sys-shape-corner-medium);
		background: var(--md-sys-color-surface-container-high); color: var(--md-sys-color-on-surface-variant);
	}
	.k-pdf { background: color-mix(in srgb, #c8102e 14%, var(--md-sys-color-surface)); color: #a40d26; }
	.k-image { background: var(--md-sys-color-tertiary-container); color: var(--md-sys-color-on-tertiary-container); }
	.k-sheet { background: var(--md-sys-color-success-container); color: var(--md-sys-color-on-success-container); }
	.k-doc, .k-text, .k-mail { background: var(--md-sys-color-secondary-container); color: var(--md-sys-color-on-secondary-container); }
	@media (prefers-color-scheme: dark) {
		.k-pdf { background: color-mix(in srgb, #ff8a8a 18%, var(--md-sys-color-surface)); color: #ffb3b3; }
	}
</style>
