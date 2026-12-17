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
	/* Red is kept for errors, so PDFs use the slate container rather than the usual PDF red. */
	.k-pdf { background: var(--md-sys-color-primary-container); color: var(--md-sys-color-on-primary-container); }
	.k-image { background: var(--md-sys-color-tertiary-container); color: var(--md-sys-color-on-tertiary-container); }
	.k-sheet { background: var(--md-sys-color-success-container); color: var(--md-sys-color-on-success-container); }
	.k-doc, .k-text, .k-mail { background: var(--md-sys-color-secondary-container); color: var(--md-sys-color-on-secondary-container); }
</style>
