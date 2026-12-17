<script>
	// Uploads to UK Company Drive, one document at a time, with progress. Files come from the file picker or are
	// dropped on the page (see add()). Each upload streams the raw file to /drive/upload.
	import { invalidateAll } from '$app/navigation';
	import Dialog from '../ui/Dialog.svelte';
	import Icon from '../Icon.svelte';
	import FileIcon from './FileIcon.svelte';
	import { formatBytes } from '../plans.js';

	/** @type {{ destinations: { company: string, path: string, label: string }[], dest: string, maxFile: number, ondone?: (msg: string) => void }} */
	let { destinations, dest = $bindable(), maxFile, ondone } = $props();

	/** @typedef {{ key: number, file: File, status: 'waiting' | 'uploading' | 'done' | 'error' | 'cancelled', loaded: number, error?: string, savedAs?: string }} Item */
	/** @type {Item[]} */
	let items = $state([]);
	let open = $state(false);
	let running = $state(false);
	/** @type {XMLHttpRequest | null} */
	let xhr = null;
	let seq = 0;
	/** @type {HTMLInputElement | undefined} */
	let picker = $state();

	const key = (/** @type {{ company: string, path: string }} */ d) => [d.company, d.path].filter(Boolean).join('/');
	const destLabel = $derived(destinations.find((d) => key(d) === dest)?.label ?? 'General');
	const done = $derived(items.filter((i) => i.status === 'done').length);
	const failed = $derived(items.filter((i) => i.status === 'error').length);
	const waiting = $derived(items.filter((i) => i.status === 'waiting' || i.status === 'uploading').length);

	/** Opens the dialog; with files, queues them. @param {FileList | File[] | null} [files] */
	export function add(files) {
		open = true;
		if (!files?.length) return;
		for (const file of files) {
			/** @type {Item} */
			const it = { key: ++seq, file, status: 'waiting', loaded: 0 };
			if (file.size > maxFile) Object.assign(it, { status: 'error', error: `Bigger than ${formatBytes(maxFile)}, the largest document the Drive takes.` });
			items.push(it);
		}
		run();
	}
	export function choose() {
		picker?.click();
	}

	/** @param {Item} it @param {string} where */
	function send(it, where) {
		return new Promise((resolve) => {
			const x = new XMLHttpRequest();
			xhr = x;
			x.open('POST', `/drive/upload?in=${encodeURIComponent(where)}&name=${encodeURIComponent(it.file.name)}`);
			x.setRequestHeader('X-Ukco-Upload', '1');
			x.setRequestHeader('Content-Type', it.file.type || 'application/octet-stream');
			x.upload.onprogress = (e) => (it.loaded = e.loaded);
			x.onload = () => {
				let body = /** @type {any} */ ({});
				try {
					body = JSON.parse(x.responseText);
				} catch {}
				if (x.status === 201) Object.assign(it, { status: 'done', loaded: it.file.size, savedAs: body.file?.name });
				else Object.assign(it, { status: 'error', error: body.message || (x.status === 413 ? `Bigger than ${formatBytes(maxFile)}.` : `Upload failed (${x.status}).`) });
				resolve(null);
			};
			x.onerror = () => resolve(Object.assign(it, { status: 'error', error: 'The connection dropped. Try again.' }));
			x.onabort = () => resolve(Object.assign(it, { status: 'cancelled' }));
			it.status = 'uploading';
			x.send(it.file);
		});
	}

	async function run() {
		if (running) return;
		running = true;
		let n = 0;
		for (let it = items.find((i) => i.status === 'waiting'); it; it = items.find((i) => i.status === 'waiting')) {
			await send(it, dest);
			if (it.status === 'done') n++;
			// The Drive is full or the plan has no Drive: the rest would fail the same way.
			if (it.status === 'error' && /Drive is full|part of the Starter and Pro/.test(it.error ?? '')) {
				for (const r of items) if (r.status === 'waiting') Object.assign(r, { status: 'error', error: 'Not uploaded: ' + it.error });
			}
		}
		xhr = null;
		running = false;
		if (n) {
			await invalidateAll();
			ondone?.(`${n} document${n === 1 ? '' : 's'} uploaded to ${destLabel}`);
		}
	}

	function cancel() {
		for (const r of items) if (r.status === 'waiting') r.status = 'cancelled';
		xhr?.abort();
	}
	function close() {
		if (running) cancel();
		open = false;
	}
	function onclose() {
		items = items.filter((i) => i.status === 'waiting' || i.status === 'uploading');
	}
	const pct = (/** @type {Item} */ it) => (it.file.size ? Math.min(100, Math.round((it.loaded / it.file.size) * 100)) : it.status === 'done' ? 100 : 0);
	const kindOf = (/** @type {File} */ f) =>
		/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name) ? 'pdf' : f.type.startsWith('image/') ? 'image' : /sheet|excel|csv/.test(f.type) || /\.(csv|xlsx?|ods)$/i.test(f.name) ? 'sheet' : 'other';
</script>

<input bind:this={picker} type="file" multiple hidden onchange={(e) => { add(e.currentTarget.files); e.currentTarget.value = ''; }} />

<Dialog bind:open title={running ? `Uploading to ${destLabel}` : items.length ? 'Upload documents' : 'Upload documents'} icon="cloud_upload" {onclose}>
	<div class="form-group dest">
		<label for="upload-dest">Upload to</label>
		<select class="input full" id="upload-dest" bind:value={dest} disabled={running}>
			{#each destinations as d (key(d))}<option value={key(d)}>{d.label}</option>{/each}
		</select>
	</div>
	{#if items.length}
		<p class="summary small muted" aria-live="polite">
			{done} of {items.length} uploaded{failed ? `, ${failed} not uploaded` : ''}{waiting ? '' : '.'}
		</p>
		<ul class="uploads">
			{#each items as it (it.key)}
				<li class="up {it.status}">
					<FileIcon kind={kindOf(it.file)} size={36} />
					<div class="main">
						<div class="name">{it.savedAs ?? it.file.name}</div>
						{#if it.status === 'error'}
							<div class="err"><Icon name="error" size={16} />{it.error}</div>
						{:else}
							<div class="bar" role="progressbar" aria-label="Upload of {it.file.name}" aria-valuemin="0" aria-valuemax="100" aria-valuenow={pct(it)}><span style="width: {pct(it)}%"></span></div>
							<div class="meta">
								{#if it.status === 'done'}<Icon name="check_circle" size={16} />Uploaded · {formatBytes(it.file.size)}
								{:else if it.status === 'uploading'}{formatBytes(it.loaded)} of {formatBytes(it.file.size)} · {pct(it)}%
								{:else if it.status === 'cancelled'}Cancelled
								{:else}Waiting · {formatBytes(it.file.size)}{/if}
							</div>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	{:else}
		<button type="button" class="drop-target" onclick={choose}>
			<Icon name="upload_file" size={40} />
			<strong>Choose documents</strong>
			<span class="small muted">PDF, photos, spreadsheets and more, up to {formatBytes(maxFile)} each. On a computer you can also drag them onto the page.</span>
		</button>
	{/if}
	{#snippet actions()}
		{#if running}
			<button type="button" class="button text" onclick={cancel}>Cancel uploads</button>
		{:else}
			<button type="button" class="button text" onclick={close}>{items.length ? 'Done' : 'Cancel'}</button>
			<button type="button" class="button" onclick={choose}><Icon name="upload" />{items.length ? 'Upload more' : 'Choose files'}</button>
		{/if}
	{/snippet}
</Dialog>

<style>
	.dest { margin-bottom: var(--space-4); }
	.summary { margin: 0 0 var(--space-3); }
	.uploads { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-2); max-height: min(50vh, 420px); overflow: auto; }
	.up { display: flex; gap: var(--space-3); align-items: center; padding: var(--space-3); border-radius: var(--md-sys-shape-corner-large); background: var(--md-sys-color-surface-container-low); }
	.main { flex: 1; min-width: 0; display: grid; gap: 6px; }
	.name { font: var(--md-sys-typescale-body-large); color: var(--md-sys-color-on-surface); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.bar { height: 4px; border-radius: 2px; background: var(--md-sys-color-secondary-container); overflow: hidden; }
	.bar span { display: block; height: 100%; border-radius: 2px; background: var(--md-sys-color-primary); transition: width 120ms linear; }
	.done .bar span { background: var(--md-sys-color-success); }
	.meta, .err { display: flex; align-items: center; gap: 4px; font: var(--md-sys-typescale-body-small); color: var(--md-sys-color-on-surface-variant); }
	.done .meta { color: var(--md-sys-color-success); }
	.err { color: var(--md-sys-color-error); align-items: flex-start; }
	.drop-target {
		display: grid; justify-items: center; gap: var(--space-2); width: 100%; padding: var(--space-6) var(--space-4); cursor: pointer; text-align: center;
		border: 2px dashed var(--md-sys-color-outline-variant); border-radius: var(--md-sys-shape-corner-extra-large);
		background: var(--md-sys-color-surface-container-low); color: var(--md-sys-color-on-surface); font: inherit;
	}
	.drop-target:hover { border-color: var(--md-sys-color-primary); background: color-mix(in srgb, var(--md-sys-color-primary) 6%, var(--md-sys-color-surface-container-low)); }
	.drop-target :global(.icon) { color: var(--md-sys-color-primary); }
</style>
