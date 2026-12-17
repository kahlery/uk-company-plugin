<script>
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import Icon from '#lib/Icon.svelte';
	import Card from '#lib/ui/Card.svelte';
	import Chip from '#lib/ui/Chip.svelte';
	import Meter from '#lib/ui/Meter.svelte';
	import EmptyState from '#lib/ui/EmptyState.svelte';
	import Breadcrumbs from '#lib/ui/Breadcrumbs.svelte';
	import Snackbar from '#lib/ui/Snackbar.svelte';
	import FileIcon from '#lib/drive/FileIcon.svelte';
	import RowMenu from '#lib/drive/RowMenu.svelte';
	import DriveDialogs from '#lib/drive/DriveDialogs.svelte';
	import Uploader from '#lib/drive/Uploader.svelte';
	import { PLANS, formatBytes } from '#lib/plans.js';
	import { dateShort, plural } from '#lib/format.js';

	let { data, form } = $props();

	const s = $derived(data.status);
	// The Drive browser shows when the plan includes Drive, or when documents are left after a downgrade.
	const showBrowser = $derived(s.included || s.files > 0);
	const here = $derived(data.loc ? [data.loc.company, data.loc.folder].filter(Boolean).join('/') : 'general');
	let uploadDest = $state('general');
	$effect(() => {
		uploadDest = here;
	});

	/** @type {'list' | 'grid'} */
	let view = $state('list');
	/** @type {'name' | 'updated' | 'size'} */
	let sort = $state('name');
	let desc = $state(false);
	onMount(() => {
		try {
			const p = JSON.parse(localStorage.getItem('ukco-drive') ?? '{}');
			if (p.view === 'grid' || p.view === 'list') view = p.view;
			if (['name', 'updated', 'size'].includes(p.sort)) sort = p.sort;
			desc = Boolean(p.desc);
		} catch {}
	});
	function remember() {
		try {
			localStorage.setItem('ukco-drive', JSON.stringify({ view, sort, desc }));
		} catch {}
	}
	/** @template {{ name: string, updated_at: number, size?: number, bytes?: number }} T @param {T[]} list @returns {T[]} */
	function sorted(list) {
		const k = sort;
		const out = [...list].sort((a, b) =>
			k === 'name' ? a.name.localeCompare(b.name, 'en-GB', { numeric: true }) : k === 'updated' ? a.updated_at - b.updated_at : (a.size ?? a.bytes ?? 0) - (b.size ?? b.bytes ?? 0)
		);
		// Names A to Z by default; dates and sizes newest/largest first by default.
		return (k === 'name') === desc ? out.reverse() : out;
	}
	const files = $derived(sorted(data.view === 'folder' ? data.files : data.view === 'search' ? data.results : []));
	const folders = $derived(data.view === 'folder' ? sorted(data.folders) : []);

	/** @type {DriveDialogs | undefined} */
	let dialogs = $state();
	/** @type {Uploader | undefined} */
	let uploader = $state();
	let snack = $state(/** @type {string | null} */ (null));
	let snackKey = $state(0);
	/** @param {string} m */
	function toast(m) {
		snack = m;
		snackKey++;
	}

	// Drag and drop: anywhere on the page, while uploads are allowed.
	let dragging = $state(false);
	let depth = 0;
	/** @param {DragEvent} e */
	const hasFiles = (e) => Boolean(e.dataTransfer?.types?.includes('Files'));
	onMount(() => {
		/** @param {DragEvent} e */
		const enter = (e) => {
			if (!s.canUpload || !hasFiles(e)) return;
			depth++;
			dragging = true;
		};
		/** @param {DragEvent} e */
		const over = (e) => {
			if (!s.canUpload || !hasFiles(e)) return;
			e.preventDefault();
			if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
		};
		const leave = () => {
			depth = Math.max(0, depth - 1);
			if (!depth) dragging = false;
		};
		/** @param {DragEvent} e */
		const drop = (e) => {
			if (!s.canUpload || !hasFiles(e)) return;
			e.preventDefault();
			depth = 0;
			dragging = false;
			uploadDest = here;
			uploader?.add(e.dataTransfer?.files ?? null);
		};
		window.addEventListener('dragenter', enter);
		window.addEventListener('dragover', over);
		window.addEventListener('dragleave', leave);
		window.addEventListener('drop', drop);
		return () => {
			window.removeEventListener('dragenter', enter);
			window.removeEventListener('dragover', over);
			window.removeEventListener('dragleave', leave);
			window.removeEventListener('drop', drop);
		};
	});

	const TYPE = /** @type {Record<string, string>} */ ({ pdf: 'PDF', image: 'Image', sheet: 'Spreadsheet', doc: 'Document', text: 'Text', mail: 'Email', archive: 'Archive', other: 'File' });
	const inHref = (/** @type {string} */ company, /** @type {string} */ folder = '') => `/drive?in=${encodeURIComponent([company, folder].filter(Boolean).join('/'))}`;
	/** @param {any} f */
	const fileItems = (f) => [
		...(f.preview ? [{ label: 'Open', icon: 'visibility', href: `/drive/view/${f.id}` }] : [{ label: 'Details', icon: 'info', href: `/drive/view/${f.id}` }]),
		{ label: 'Download', icon: 'download', href: `/drive/file/${f.id}`, download: true },
		{ label: 'Rename', icon: 'edit', onclick: () => dialogs?.open('rename', { type: 'file', ...f }) },
		{ label: 'Move to…', icon: 'drive_file_move', onclick: () => dialogs?.open('move', { type: 'file', ...f }) },
		...(data.owner ? [{ label: 'Delete', icon: 'delete', danger: true, onclick: () => dialogs?.open('delete', { type: 'file', ...f }) }] : [])
	];
	/** @param {{ name: string, path: string }} d */
	const folderItems = (d) => {
		const t = { type: /** @type {'folder'} */ ('folder'), name: d.name, company: data.loc?.company ?? 'general', folder: d.path };
		return [
			{ label: 'Rename', icon: 'edit', onclick: () => dialogs?.open('rename', t) },
			{ label: 'Move to…', icon: 'drive_file_move', onclick: () => dialogs?.open('move', t) },
			...(data.owner ? [{ label: 'Delete', icon: 'delete', danger: true, onclick: () => dialogs?.open('delete', t) }] : [])
		];
	};
	const parentHref = $derived(data.crumbs.length > 1 ? data.crumbs[data.crumbs.length - 2].href : '/drive');
	const paid = PLANS.filter((p) => p.driveBytes > 0);
	const pageTitle = $derived(data.view === 'folder' && data.loc ? `${data.loc.folder ? data.loc.folder.split('/').pop() : data.loc.name} – UK Company Drive` : 'UK Company Drive');
</script>

<svelte:head><title>{pageTitle} – uk-company</title></svelte:head>

{#if dragging}
	<div class="drop-overlay" aria-hidden="true">
		<div class="drop-card"><Icon name="upload_file" size={48} /><strong>Drop to upload</strong><span>to {data.loc ? [data.loc.name, ...(data.loc.folder ? data.loc.folder.split('/') : [])].join(' / ') : 'General'}</span></div>
	</div>
{/if}

<header class="page-header drive-head">
	<div>
		<span class="eyebrow">{data.wsName}</span>
		<h1 class="l">UK Company Drive</h1>
		<p class="lead">Letters from HMRC and Companies House, receipts, invoices, bank statements and signed accounts, kept together for everyone in the workspace.</p>
	</div>
	{#if showBrowser}
		<div class="actions">
			{#if s.canUpload}
				<button type="button" class="button tonal" onclick={() => dialogs?.open('folder', here)}><Icon name="create_new_folder" />New folder</button>
				<button type="button" class="button" onclick={() => { uploadDest = here; uploader?.choose(); }}><Icon name="upload" />Upload</button>
			{/if}
		</div>
	{/if}
</header>

{#if form?.error}
	<div class="error-summary" role="alert"><h2>That did not work</h2><p>{form.error}</p></div>
{/if}

{#if !showBrowser}
	<!-- Free plan, nothing stored: what the Drive is and how to get it. -->
	<section class="upgrade card brand" aria-labelledby="upgrade-title">
		<div class="upgrade-text">
			<span class="upgrade-icon"><Icon name="hard_drive" size={32} /></span>
			<h2 id="upgrade-title">UK Company Drive comes with Starter and Pro</h2>
			<p>Keep the company’s real paperwork in one safe place: letters from HMRC and Companies House, receipts, invoices, bank statements and signed accounts. Everyone in the workspace can open them, and Claude can file the letters it reads for you.</p>
			<p class="small">The Free plan stays as it is: your knowledge lives on your computer and is never uploaded.</p>
			<div class="button-group">
				{#if data.owner}
					<a class="button tonal" href="/pricing"><Icon name="sell" />Compare plans</a>
				{:else}
					<p class="small">Ask the workspace owner, {data.ownerEmail}, to choose Starter or Pro.</p>
				{/if}
				<a class="button text" href="/local">Open knowledge on this computer</a>
			</div>
		</div>
		<ul class="upgrade-plans">
			{#each paid as p (p.id)}
				<li>
					<span class="plan-name">{p.name}</span>
					<span class="plan-size">{formatBytes(p.driveBytes)}</span>
					<span class="small">of documents · {p.price} {p.period}</span>
				</li>
			{/each}
			<li class="foot small">Up to {formatBytes(s.maxFile)} per document. PDFs and photos open right in the browser.</li>
		</ul>
	</section>
{:else}
	<div class="drive">
		<div class="drive-main">
			{#if s.over || !s.included}
				<div class="notification warn" role="note">
					<div class="title">{s.included ? 'The Drive is over its plan’s storage' : 'This plan does not include UK Company Drive'}</div>
					<p>{s.included ? `It holds ${formatBytes(s.used)}; the ${data.plan.name} plan includes ${formatBytes(s.limit)}.` : `The ${data.plan.name} plan has no Drive storage.`} Every document stays readable and can be downloaded or deleted, but nothing new can be uploaded{s.included ? ' until it is under the limit' : ''}.</p>
					{#if data.owner}<div class="button-group"><a class="button tonal small" href="/pricing">Compare plans</a></div>{/if}
				</div>
			{/if}

			<div class="toolbar">
				<form class="search-field compact" method="GET" action="/drive" role="search">
					<label class="visually-hidden" for="drive-q">Search the Drive</label>
					<input class="input" id="drive-q" name="q" type="search" value={data.q} placeholder="Search documents by name" autocomplete="off" />
				</form>
				<div class="tools">
					<label class="sort">
						<span class="visually-hidden">Sort by</span>
						<Icon name="sort" size={20} />
						<select bind:value={sort} onchange={remember} aria-label="Sort by">
							<option value="name">Name</option>
							<option value="updated">Last changed</option>
							<option value="size">Size</option>
						</select>
					</label>
					<button type="button" class="icon-button" aria-label={desc ? 'Reverse order (on)' : 'Reverse order'} aria-pressed={desc} title="Reverse order" onclick={() => { desc = !desc; remember(); }}><Icon name="swap_horiz" /></button>
					<div class="segmented" role="group" aria-label="View">
						<button type="button" aria-pressed={view === 'list'} onclick={() => { view = 'list'; remember(); }} title="List"><Icon name="view_list" size={20} /><span class="visually-hidden">List</span></button>
						<button type="button" aria-pressed={view === 'grid'} onclick={() => { view = 'grid'; remember(); }} title="Grid"><Icon name="grid_view" size={20} /><span class="visually-hidden">Grid</span></button>
					</div>
				</div>
			</div>

			{#if data.view === 'search'}
				<div class="section-head here">
					<h2>Results for “{data.q}”</h2>
					<a href="/drive">Clear search</a>
				</div>
				{#if files.length}
					{@render fileList(files, true)}
				{:else}
					<EmptyState icon="search" title="Nothing matches" level={3} compact>
						<p>No document or folder name contains “{data.q}”. The search looks at names, not at what is inside documents.</p>
					</EmptyState>
				{/if}
			{:else if data.view === 'root'}
				<section aria-labelledby="folders-title">
					<div class="section-head"><h2 id="folders-title">Folders</h2></div>
					<div class="folder-grid top">
						{#each data.top as t (t.company)}
							<a class="folder-card top" href={inHref(t.company)}>
								<span class="fc-icon" class:general={t.company === 'general'}><Icon name={t.company === 'general' ? 'folder' : 'apartment'} filled={t.company === 'general'} /></span>
								<span class="fc-text">
									<span class="fc-name">{t.name}</span>
									<span class="fc-sub">{t.company === 'general' ? 'Not about one company' : t.number ? `Company ${t.number}` : t.company}</span>
									<span class="fc-sub">{t.files ? `${plural(t.files, 'document')} · ${formatBytes(t.bytes)}` : 'Empty'}</span>
								</span>
							</a>
						{/each}
					</div>
					{#if data.top.length === 1}
						<p class="small muted hint-line">Company folders appear here for each company in this workspace’s knowledge{data.plan.companies ? ` (up to ${plural(data.plan.companies, 'company', 'companies')} on ${data.plan.name})` : ''}. Sync a company from Claude Code to add one.</p>
					{/if}
				</section>
				<section class="recent" aria-labelledby="recent-title">
					<div class="section-head"><h2 id="recent-title">Recent documents</h2></div>
					{#if data.recent.length}
						{@render fileList(data.recent, true)}
					{:else}
						{@render emptyDrop('Nothing uploaded yet', 'Upload a letter, receipt or statement to start. Or ask Claude to file the letters it reads for you.')}
					{/if}
				</section>
			{:else if data.view === 'folder' && data.loc}
				<div class="folder-head">
					<Breadcrumbs items={data.crumbs} />
					<div class="folder-title">
						<a class="icon-button back" href={parentHref} aria-label="Up one folder"><Icon name="arrow_back" /></a>
						<h2>{data.loc.folder ? data.loc.folder.split('/').pop() : data.loc.name}</h2>
						{#if data.loc.folder}
							{@const self = { type: /** @type {'folder'} */ ('folder'), name: data.loc.folder.split('/').pop() ?? '', company: data.loc.company, folder: data.loc.folder }}
							<RowMenu label="Folder actions" items={[
								{ label: 'Rename folder', icon: 'edit', onclick: () => dialogs?.open('rename', self, { follow: true }) },
								{ label: 'Move folder to…', icon: 'drive_file_move', onclick: () => dialogs?.open('move', self, { follow: true }) },
								...(data.owner ? [{ label: 'Delete folder', icon: 'delete', danger: true, onclick: () => dialogs?.open('delete', self, { back: parentHref }) }] : [])
							]} />
						{:else if data.loc.number}
							<Chip tone="neutral" small>Company {data.loc.number}</Chip>
						{/if}
					</div>
				</div>

				{#if data.suggested.length}
					<div class="suggest">
						<div class="suggest-text"><Icon name="create_new_folder" size={20} /><span>Suggested folders for {data.loc.name}</span></div>
						<div class="chip-row">
							{#each data.suggested as name (name)}
								<form method="POST" action="?/suggested" use:enhance={() => async ({ result }) => { await invalidateAll(); if (result.type === 'success') toast(`Folder “${name}” created`); }}>
									<input type="hidden" name="in" value={here} />
									<input type="hidden" name="name" value={name} />
									<button class="chip outlined suggest-chip"><Icon name="add" size={18} />{name}</button>
								</form>
							{/each}
							{#if data.suggested.length > 1}
								<form method="POST" action="?/suggested" use:enhance={() => async ({ result }) => { await invalidateAll(); if (result.type === 'success') toast('Suggested folders created'); }}>
									<input type="hidden" name="in" value={here} />
									{#each data.suggested as name (name)}<input type="hidden" name="name" value={name} />{/each}
									<button class="button text small">Add all</button>
								</form>
							{/if}
						</div>
					</div>
				{/if}

				{#if folders.length}
					<section aria-label="Folders">
						<div class="folder-grid">
							{#each folders as d (d.path)}
								<div class="folder-card">
									<a href={inHref(data.loc.company, d.path)} class="fc-link">
										<span class="fc-icon"><Icon name="folder" filled /></span>
										<span class="fc-text">
											<span class="fc-name">{d.name}</span>
											<span class="fc-sub">{d.files ? `${plural(d.files, 'document')} · ${formatBytes(d.bytes)}` : 'Empty'}</span>
										</span>
									</a>
									<RowMenu label="Actions for folder {d.name}" items={folderItems(d)} />
								</div>
							{/each}
						</div>
					</section>
				{/if}

				{#if files.length}
					<section aria-label="Documents" class="docs">
						{@render fileList(files, false)}
					</section>
				{:else if !folders.length || s.canUpload}
					{@render emptyDrop(folders.length ? 'No documents directly in this folder' : 'This folder is empty', s.canUpload ? 'Drag documents here, or choose Upload.' : 'Nothing can be uploaded on the current plan.')}
				{/if}
			{/if}
		</div>

		<aside class="drive-side" aria-label="Storage">
			<Card title="Storage" icon="hard_drive">
				{#if s.included}
					<Meter value={s.used} max={s.limit} label="Drive" text="{formatBytes(s.used)} of {formatBytes(s.limit)}" over={s.over} />
				{:else}
					<p class="big">{formatBytes(s.used)}</p>
				{/if}
				<p class="small muted">{plural(s.files, 'document')} on the {data.plan.name} plan. Up to {formatBytes(s.maxFile)} each. Knowledge files are counted separately.</p>
				{#snippet actions()}
					{#if data.owner}<a class="button text small" href={s.included ? '/account#plan' : '/pricing'}>{s.included ? 'Plan and usage' : 'Compare plans'}</a>{/if}
				{/snippet}
			</Card>
			<Card variant="outlined" title="Who can do what" icon="groups">
				<p class="small">Everyone in <strong>{data.wsName}</strong> can open, upload, rename and move documents. {data.owner ? 'Only you, the owner, can delete them (admins cannot).' : `Only the owner, ${data.ownerEmail}, can delete them; admins and members cannot.`}</p>
			</Card>
			<Card variant="tonal" title="Ask Claude to file it" icon="mail">
				<p class="small">When Claude reads a letter from HMRC or Companies House, or a receipt, it can save the PDF here: “save this letter to the Drive”.</p>
			</Card>
		</aside>
	</div>
{/if}

{#snippet emptyDrop(/** @type {string} */ title, /** @type {string} */ body)}
	{#if s.canUpload}
		<button type="button" class="empty-drop" onclick={() => { uploadDest = here; uploader?.choose(); }}>
			<span class="empty-icon"><Icon name="cloud_upload" /></span>
			<strong>{title}</strong>
			<span class="small muted">{body}</span>
		</button>
	{:else}
		<EmptyState icon="folder_open" {title} level={3} compact><p>{body}</p></EmptyState>
	{/if}
{/snippet}

{#snippet fileList(/** @type {any[]} */ list, /** @type {boolean} */ showWhere)}
	{#if view === 'grid'}
		<ul class="file-grid">
			{#each list as f (f.id)}
				<li class="file-card">
					<a class="thumb" href="/drive/view/{f.id}" aria-label="Open {f.name}">
						{#if f.kind === 'image' && f.preview}
							<img src="/drive/file/{f.id}?inline=1" alt="" loading="lazy" />
						{:else}
							<FileIcon kind={f.kind} size={64} />
						{/if}
					</a>
					<div class="fc-foot">
						<FileIcon kind={f.kind} size={24} />
						<a class="fname" href="/drive/view/{f.id}" title={f.name}>{f.name}</a>
						<RowMenu label="Actions for {f.name}" items={fileItems(f)} />
					</div>
					<div class="fmeta">{formatBytes(f.size)} · {dateShort(f.updated_at)}</div>
				</li>
			{/each}
		</ul>
	{:else}
		<ul class="rows file-rows card flush">
			{#each list as f (f.id)}
				<li class="row file-row">
					<FileIcon kind={f.kind} />
					<div class="row-main">
						<a class="row-title fname" href="/drive/view/{f.id}">{f.name}</a>
						<div class="row-sub">
							{#if showWhere}<a class="where" href={inHref(f.company, f.folder)}>{[f.companyName, ...(f.folder ? f.folder.split('/') : [])].join(' / ')}</a>{' · '}{/if}{TYPE[f.kind]} · {formatBytes(f.size)} · {dateShort(f.updated_at)}{f.uploaded_by ? ` · ${f.uploaded_by}` : ''}
						</div>
					</div>
					<div class="row-end">
						<a class="icon-button hide-phone" href="/drive/file/{f.id}" download aria-label="Download {f.name}" title="Download"><Icon name="download" /></a>
						<RowMenu label="Actions for {f.name}" items={fileItems(f)} />
					</div>
				</li>
			{/each}
		</ul>
	{/if}
{/snippet}

<DriveDialogs bind:this={dialogs} destinations={data.destinations} owner={data.owner} ownerEmail={data.ownerEmail} ondone={toast} />
{#if s.canUpload}
	<Uploader bind:this={uploader} destinations={data.destinations} bind:dest={uploadDest} maxFile={s.maxFile} ondone={toast} />
{/if}
<Snackbar message={snack} key={snackKey} />

<style>
	.drive-head .lead { max-width: 46em; }
	.drive { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: var(--space-6); align-items: start; }
	.drive-main { min-width: 0; display: grid; gap: var(--space-6); }
	.drive-main > * { margin: 0; }
	.drive-side { display: grid; gap: var(--space-4); position: sticky; top: calc(var(--top-bar-height) + var(--space-4)); }
	@media (max-width: 1099px) {
		.drive { grid-template-columns: minmax(0, 1fr); }
		.drive-side { position: static; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); }
	}

	.toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3); }
	.toolbar .search-field { flex: 1 1 260px; }
	.tools { display: flex; align-items: center; gap: var(--space-2); }
	.sort { position: relative; display: inline-flex; align-items: center; gap: 6px; height: 40px; padding: 0 8px 0 12px; border-radius: var(--md-sys-shape-corner-full); border: 1px solid var(--md-sys-color-outline-variant); color: var(--md-sys-color-on-surface-variant); }
	.sort select { appearance: none; border: 0; background: transparent; font: var(--md-sys-typescale-label-large); color: var(--md-sys-color-on-surface); padding: 0 18px 0 0; cursor: pointer; background-image: linear-gradient(45deg, transparent 50%, currentColor 50%), linear-gradient(135deg, currentColor 50%, transparent 50%); background-position: right 6px center, right 1px center; background-size: 5px 5px; background-repeat: no-repeat; }
	.segmented { display: inline-flex; border: 1px solid var(--md-sys-color-outline); border-radius: var(--md-sys-shape-corner-full); overflow: hidden; }
	.segmented button { display: grid; place-items: center; width: 48px; height: 38px; border: 0; background: transparent; color: var(--md-sys-color-on-surface); cursor: pointer; }
	.segmented button + button { border-left: 1px solid var(--md-sys-color-outline); }
	.segmented button[aria-pressed='true'] { background: var(--md-sys-color-secondary-container); color: var(--md-sys-color-on-secondary-container); }
	.icon-button[aria-pressed='true'] { background: var(--md-sys-color-secondary-container); color: var(--md-sys-color-on-secondary-container); }

	.here { margin-bottom: calc(-1 * var(--space-3)); }
	.hint-line { margin: var(--space-3) 0 0; }
	.folder-grid { display: grid; gap: var(--space-3); grid-template-columns: repeat(auto-fill, minmax(min(100%, 250px), 1fr)); }
	.folder-grid.top { grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr)); }
	.folder-card { position: relative; display: flex; align-items: center; gap: var(--space-2); min-height: 64px; padding: var(--space-2) var(--space-2) var(--space-2) var(--space-3); border-radius: var(--md-sys-shape-corner-large); background: var(--md-sys-color-surface-container-low); border: 1px solid var(--md-sys-color-outline-variant); color: var(--md-sys-color-on-surface); text-decoration: none; transition: background-color var(--md-sys-motion-duration-short2) linear; }
	.folder-card:hover { background: var(--md-sys-color-surface-container); }
	.folder-card.top { padding: var(--space-4); gap: var(--space-3); align-items: flex-start; }
	.fc-link { flex: 1; min-width: 0; display: flex; align-items: center; gap: var(--space-3); color: inherit; text-decoration: none; padding: var(--space-1) 0; }
	.fc-link:hover .fc-name, a.folder-card:hover .fc-name { text-decoration: underline; text-underline-offset: 0.2em; }
	.fc-icon { display: grid; place-items: center; flex: none; width: 40px; height: 40px; border-radius: var(--md-sys-shape-corner-medium); background: var(--md-sys-color-secondary-container); color: var(--md-sys-color-on-secondary-container); }
	.folder-card:not(.top) .fc-icon { background: none; color: var(--md-sys-color-primary); width: 32px; }
	.fc-icon.general { background: var(--md-sys-color-primary-container); color: var(--md-sys-color-on-primary-container); }
	.fc-text { display: grid; min-width: 0; }
	.fc-name { font: var(--md-sys-typescale-title-medium); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.top .fc-name { font: var(--md-sys-typescale-title-large); font-weight: var(--md-sys-typescale-emphasized-weight); white-space: normal; }
	.fc-sub { font: var(--md-sys-typescale-body-small); color: var(--md-sys-color-on-surface-variant); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

	.folder-head { display: grid; gap: var(--space-2); }
	.folder-title { display: flex; align-items: center; gap: var(--space-2); }
	.folder-title h2 { margin: 0; overflow-wrap: anywhere; }
	.folder-title .back { margin-left: -8px; }

	.suggest { display: grid; gap: var(--space-3); padding: var(--space-4) var(--space-5); border-radius: var(--md-sys-shape-corner-extra-large); background: var(--md-sys-color-surface-container-low); }
	.suggest-text { display: flex; align-items: center; gap: var(--space-2); font: var(--md-sys-typescale-title-small); color: var(--md-sys-color-on-surface-variant); }
	.suggest .chip-row { margin: 0; align-items: center; }
	.suggest form { display: contents; }
	.suggest-chip { cursor: pointer; font: var(--md-sys-typescale-label-large); background: var(--md-sys-color-surface); }
	.suggest-chip:hover { background: var(--md-sys-color-secondary-container); }

	.file-rows { margin: 0; padding: 0; overflow: visible; }
	.file-row { min-height: 68px; }
	.file-row .fname { display: block; color: var(--md-sys-color-on-surface); text-decoration: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.file-row .fname:hover { text-decoration: underline; text-underline-offset: 0.2em; }
	.where { color: var(--md-sys-color-primary); }
	.file-grid { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-3); grid-template-columns: repeat(auto-fill, minmax(min(100%, 200px), 1fr)); }
	.file-card { min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-2); padding: var(--space-2) var(--space-2) var(--space-3); border-radius: var(--md-sys-shape-corner-large); background: var(--md-sys-color-surface-container-low); border: 1px solid var(--md-sys-color-outline-variant); }
	.thumb { position: relative; display: grid; place-items: center; aspect-ratio: 4 / 3; overflow: hidden; border-radius: var(--md-sys-shape-corner-medium); background: var(--md-sys-color-surface); }
	.thumb img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
	.fc-foot { display: flex; align-items: center; gap: var(--space-2); min-width: 0; padding-left: var(--space-1); }
	.fc-foot .fname { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: var(--md-sys-typescale-title-small); color: var(--md-sys-color-on-surface); text-decoration: none; }
	.fmeta { padding-left: var(--space-2); font: var(--md-sys-typescale-body-small); color: var(--md-sys-color-on-surface-variant); }

	.empty-drop { display: grid; justify-items: center; gap: var(--space-2); width: 100%; padding: var(--space-8) var(--space-4); cursor: pointer; text-align: center; font: inherit; color: var(--md-sys-color-on-surface); border: 2px dashed var(--md-sys-color-outline-variant); border-radius: var(--md-sys-shape-corner-extra-large); background: transparent; }
	.empty-drop:hover { border-color: var(--md-sys-color-primary); background: color-mix(in srgb, var(--md-sys-color-primary) 5%, transparent); }
	.empty-drop strong { font: var(--md-sys-typescale-title-medium); }

	.drop-overlay { position: fixed; inset: 0; z-index: 50; display: grid; place-items: center; background: color-mix(in srgb, var(--md-sys-color-primary) 16%, transparent); backdrop-filter: blur(2px); pointer-events: none; }
	.drop-card { display: grid; justify-items: center; gap: var(--space-2); padding: var(--space-7) var(--space-9); border-radius: var(--md-sys-shape-corner-extra-large); border: 2px dashed var(--md-sys-color-primary); background: var(--md-sys-color-surface-container-lowest); color: var(--md-sys-color-primary); box-shadow: var(--md-sys-elevation-3); }
	.drop-card strong { font: var(--md-sys-typescale-headline-small); color: var(--md-sys-color-on-surface); }
	.drop-card span { color: var(--md-sys-color-on-surface-variant); }

	.upgrade { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); gap: var(--space-6); padding: var(--space-7); align-items: center; }
	.upgrade-icon { display: inline-grid; place-items: center; width: 56px; height: 56px; border-radius: var(--md-sys-shape-corner-large); background: color-mix(in srgb, currentColor 14%, transparent); margin-bottom: var(--space-4); }
	.upgrade h2 { margin-top: 0; }
	.upgrade h2, .upgrade p { color: inherit; }
	.upgrade .button.text { color: inherit; }
	.upgrade-plans { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-3); }
	.upgrade-plans li:not(.foot) { display: grid; grid-template-columns: 1fr auto; align-items: baseline; gap: 0 var(--space-3); padding: var(--space-4) var(--space-5); border-radius: var(--md-sys-shape-corner-large); background: color-mix(in srgb, var(--md-sys-color-surface) 92%, transparent); color: var(--md-sys-color-on-surface); }
	.plan-name { font: var(--md-sys-typescale-title-medium); }
	.plan-size { grid-row: span 2; font: var(--md-sys-typescale-headline-medium); font-weight: var(--md-sys-typescale-emphasized-weight); color: var(--md-sys-color-primary); }
	.upgrade-plans .small { color: var(--md-sys-color-on-surface-variant); }
	.upgrade-plans .foot { padding: 0 var(--space-2); color: inherit; opacity: 0.85; }
	@media (max-width: 899px) {
		.upgrade { grid-template-columns: minmax(0, 1fr); padding: var(--space-5); }
	}
	@media (max-width: 599px) {
		.toolbar { gap: var(--space-2); }
		.tools { width: 100%; justify-content: space-between; }
		.hide-phone { display: none; }
		.file-row { align-items: center; }
		.drive-head .actions { width: 100%; }
		.drive-head .actions .button { flex: 1; }
	}
</style>
