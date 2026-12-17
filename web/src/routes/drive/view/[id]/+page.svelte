<script>
	import Icon from '#lib/Icon.svelte';
	import EmptyState from '#lib/ui/EmptyState.svelte';
	import Breadcrumbs from '#lib/ui/Breadcrumbs.svelte';
	import Snackbar from '#lib/ui/Snackbar.svelte';
	import FileIcon from '#lib/drive/FileIcon.svelte';
	import DriveDialogs from '#lib/drive/DriveDialogs.svelte';
	import { formatBytes } from '#lib/plans.js';
	import { dateTime } from '#lib/format.js';

	let { data, form } = $props();
	const f = $derived(data.file);
	/** @type {DriveDialogs | undefined} */
	let dialogs = $state();
	let snack = $state(/** @type {string | null} */ (null));
	let snackKey = $state(0);
	const TYPE = /** @type {Record<string, string>} */ ({ pdf: 'PDF', image: 'Image', sheet: 'Spreadsheet', doc: 'Document', text: 'Text', mail: 'Email', archive: 'Archive', other: 'File' });
	const target = $derived({ type: /** @type {'file'} */ ('file'), id: f.id, name: f.name, company: f.company, folder: f.folder });
	const where = $derived([f.companyName, ...(f.folder ? f.folder.split('/') : [])].join(' / '));
</script>

<svelte:head><title>{f.name} – UK Company Drive – uk-company</title></svelte:head>

<div class="doc-page">
	<Breadcrumbs items={data.crumbs} />
	<header class="doc-top">
		<FileIcon kind={f.kind} size={48} />
		<div class="doc-name">
			<h1>{f.name}</h1>
			<p class="muted">{TYPE[f.kind]} · {formatBytes(f.size)} · in <a href={data.folderHref}>{where}</a></p>
		</div>
		<div class="doc-buttons">
			<a class="button" href="/drive/file/{f.id}" download><Icon name="download" />Download</a>
			<button type="button" class="button tonal" onclick={() => dialogs?.open('rename', target)}><Icon name="edit" />Rename</button>
			<button type="button" class="button outlined" onclick={() => dialogs?.open('move', target)}><Icon name="drive_file_move" />Move</button>
			{#if data.owner}<button type="button" class="button text danger" onclick={() => dialogs?.open('delete', target, { back: data.folderHref })}><Icon name="delete" />Delete</button>{/if}
		</div>
	</header>

	{#if form?.error}
		<div class="error-summary" role="alert"><h2>That did not work</h2><p>{form.error}</p></div>
	{/if}

	<div class="doc-layout">
		<section class="viewer" aria-label="Preview">
			{#if f.preview && f.kind === 'pdf'}
				<iframe src="/drive/file/{f.id}?inline=1" title="Preview of {f.name}"></iframe>
				<p class="small muted viewer-note">If the preview does not show, <a href="/drive/file/{f.id}?inline=1" target="_blank" rel="noopener">open the PDF in a new tab</a> or download it.</p>
			{:else if f.preview && f.kind === 'image'}
				<a class="image-frame" href="/drive/file/{f.id}?inline=1" target="_blank" rel="noopener"><img src="/drive/file/{f.id}?inline=1" alt="Preview of {f.name}" /></a>
			{:else}
				<EmptyState icon="visibility" title="No preview for this type" level={2}>
					<p>PDFs and photos open here. Download this {TYPE[f.kind].toLowerCase()} to open it on your computer.</p>
					{#snippet actions()}<a class="button" href="/drive/file/{f.id}" download><Icon name="download" />Download</a>{/snippet}
				</EmptyState>
			{/if}
		</section>
		<aside class="details" aria-labelledby="details-title">
			<h2 id="details-title" class="m">Details</h2>
			<dl class="summary-list">
				<div><dt>Folder</dt><dd><a href={data.folderHref}>{where}</a></dd></div>
				<div><dt>Type</dt><dd>{TYPE[f.kind]} <span class="muted small">({f.mime})</span></dd></div>
				<div><dt>Size</dt><dd>{formatBytes(f.size)}</dd></div>
				<div><dt>Uploaded</dt><dd>{dateTime(f.created_at)}{#if f.uploaded_by}<br /><span class="muted small">by {f.uploaded_by}</span>{/if}</dd></div>
				{#if f.updated_at !== f.created_at}<div><dt>Changed</dt><dd>{dateTime(f.updated_at)}</dd></div>{/if}
				<div><dt>SHA-256 checksum</dt><dd><code class="hash" title={f.sha256}>{f.sha256.slice(0, 24)}…</code></dd></div>
			</dl>
			<p class="small muted">{data.owner ? 'Everyone in the workspace can open this document. Only you, the owner, can delete it.' : `Everyone in the workspace can open this document. Only the owner, ${data.ownerEmail}, can delete it.`}</p>
		</aside>
	</div>
</div>

<DriveDialogs bind:this={dialogs} destinations={data.destinations} owner={data.owner} ownerEmail={data.ownerEmail} ondone={(m) => { snack = m; snackKey++; }} />
<Snackbar message={snack} key={snackKey} />

<style>
	.doc-page { display: grid; gap: var(--space-5); }
	.doc-top { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-4); }
	.doc-name { flex: 1 1 320px; min-width: 0; }
	.doc-name h1 { margin: 0; font: var(--md-sys-typescale-headline-medium); overflow-wrap: anywhere; }
	.doc-name p { margin: 4px 0 0; }
	.doc-buttons { display: flex; flex-wrap: wrap; gap: var(--space-2); }
	.doc-layout { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: var(--space-6); align-items: start; }
	.viewer { min-width: 0; }
	.viewer iframe { display: block; width: 100%; height: min(80vh, 1100px); border: 1px solid var(--md-sys-color-outline-variant); border-radius: var(--md-sys-shape-corner-large); background: var(--md-sys-color-surface-container); }
	.viewer-note { margin: var(--space-2) 0 0; }
	.image-frame { display: grid; place-items: center; padding: var(--space-4); border-radius: var(--md-sys-shape-corner-large); background: var(--md-sys-color-surface-container); }
	.image-frame img { max-width: 100%; max-height: 75vh; border-radius: var(--md-sys-shape-corner-small); box-shadow: var(--md-sys-elevation-1); }
	.details h2 { margin-top: 0; }
	@media (min-width: 1100px) {
		.details :global(.summary-list > div) { grid-template-columns: minmax(0, 1fr); gap: 2px; padding: 12px var(--space-5); }
	}
	.hash { font-size: 0.85em; }
	@media (max-width: 1099px) {
		.doc-layout { grid-template-columns: minmax(0, 1fr); }
		.viewer iframe { height: 70vh; }
	}
	@media (max-width: 599px) {
		.doc-buttons { width: 100%; }
		.doc-buttons .button { flex: 1 1 auto; }
	}
</style>
