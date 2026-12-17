<script>
	// Rename, move, delete and new-folder dialogs for UK Company Drive. Each is a form posting to an action of /drive,
	// so they work from the folder pages and from a document's page. Call open(kind, target) through bind:this.
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import Dialog from '../ui/Dialog.svelte';
	import Icon from '../Icon.svelte';

	/** @typedef {{ type: 'file', id: string, name: string, company: string, folder: string } | { type: 'folder', name: string, company: string, folder: string }} Target */
	/** @type {{ destinations: { company: string, path: string, label: string }[], owner: boolean, ownerEmail: string, ondone?: (msg: string) => void, afterDelete?: string | null }} */
	let { destinations, owner, ownerEmail, ondone, afterDelete = null } = $props();

	/** @type {'rename' | 'move' | 'delete' | 'folder' | null} */
	let kind = $state(null);
	/** @type {Target | null} */
	let target = $state(null);
	/** Where a new folder goes ("company/folder"). */
	let here = $state('');
	let error = $state('');
	let busy = $state(false);
	let dialogOpen = $state(false);
	/** After deleting: go here. After renaming or moving a folder: follow it to its new place. */
	let back = $state(/** @type {string | null} */ (null));
	let follow = $state(false);

	/** @param {'rename' | 'move' | 'delete' | 'folder'} k @param {Target | string} t @param {{ back?: string | null, follow?: boolean }} [opts] */
	export function open(k, t, opts = {}) {
		kind = k;
		error = '';
		back = opts.back ?? afterDelete;
		follow = opts.follow ?? false;
		if (typeof t === 'string') {
			here = t;
			target = null;
		} else target = t;
		dialogOpen = true;
	}

	const loc = (/** @type {Target} */ t) => [t.company, t.folder].filter(Boolean).join('/');
	const current = $derived(target ? (target.type === 'file' ? loc(target) : [target.company, target.folder.split('/').slice(0, -1).join('/')].filter(Boolean).join('/')) : '');
	// A folder cannot move into itself or below itself.
	const moveChoices = $derived(
		target?.type === 'folder'
			? destinations.filter((d) => !(d.company === target?.company && (d.path === target.folder || d.path.startsWith(target.folder + '/'))))
			: destinations
	);
	const key = (/** @type {{ company: string, path: string }} */ d) => [d.company, d.path].filter(Boolean).join('/');

	/** @type {import('@sveltejs/kit').SubmitFunction} */
	const submit = () => {
		busy = true;
		error = '';
		const what = kind;
		const name = target?.name ?? '';
		return async ({ result }) => {
			busy = false;
			if (result.type === 'failure') {
				error = String(result.data?.error ?? 'That did not work.');
				return;
			}
			if (result.type === 'error') {
				error = result.error?.message ?? 'Something went wrong.';
				return;
			}
			dialogOpen = false;
			const msg =
				what === 'rename' ? `Renamed to “${result.type === 'success' ? result.data?.renamed : ''}”`
				: what === 'move' ? `Moved “${name}”`
				: what === 'delete' ? `Deleted “${name}”`
				: `Folder “${result.type === 'success' ? result.data?.created?.split('/').pop() : ''}” created`;
			if (result.type === 'redirect') await goto(result.location, { invalidateAll: true });
			else if (follow && result.type === 'success' && result.data?.location) await goto(`/drive?in=${encodeURIComponent(String(result.data.location))}`, { invalidateAll: true });
			else await invalidateAll();
			ondone?.(msg);
		};
	};
	const titles = { rename: 'Rename', move: 'Move to', delete: 'Delete', folder: 'New folder' };
	const icons = { rename: 'edit', move: 'drive_file_move', delete: 'delete', folder: 'create_new_folder' };
</script>

<Dialog bind:open={dialogOpen} title={kind ? `${titles[kind]}${kind !== 'folder' && target ? ` ${target.type === 'file' ? 'document' : 'folder'}` : ''}` : ''} icon={kind ? icons[kind] : undefined}>
	{#if kind === 'folder'}
		<form method="POST" action="/drive?/folder" use:enhance={submit} id="drive-dialog-form">
			<input type="hidden" name="in" value={here} />
			<div class="form-group" class:error>
				<label for="drive-folder-name">Folder name</label>
				{#if error}<p class="error-message" id="drive-folder-err">{error}</p>{/if}
				<input class="input full" id="drive-folder-name" name="name" maxlength="80" required autocomplete="off" placeholder="For example: VAT returns 2026" aria-describedby={error ? 'drive-folder-err' : undefined} />
			</div>
		</form>
	{:else if kind === 'rename' && target}
		<form method="POST" action="/drive?/rename" use:enhance={submit} id="drive-dialog-form">
			{#if target.type === 'file'}<input type="hidden" name="id" value={target.id} />{:else}<input type="hidden" name="in" value={loc(target)} />{/if}
			<div class="form-group" class:error>
				<label for="drive-rename">New name</label>
				{#if error}<p class="error-message" id="drive-rename-err">{error}</p>{/if}
				<input class="input full" id="drive-rename" name="name" value={target.name} maxlength={target.type === 'file' ? 180 : 80} required autocomplete="off" aria-describedby={error ? 'drive-rename-err' : undefined} />
			</div>
		</form>
	{:else if kind === 'move' && target}
		<form method="POST" action="/drive?/move" use:enhance={submit} id="drive-dialog-form">
			{#if target.type === 'file'}<input type="hidden" name="id" value={target.id} />{:else}<input type="hidden" name="in" value={loc(target)} />{/if}
			<p>Move <strong>{target.name}</strong> to:</p>
			<div class="form-group" class:error>
				<label for="drive-move-to">Folder</label>
				{#if error}<p class="error-message" id="drive-move-err">{error}</p>{/if}
				<select class="input full" id="drive-move-to" name="to" aria-describedby={error ? 'drive-move-err' : undefined}>
					{#each moveChoices as d (key(d))}
						<option value={key(d)} selected={key(d) === current} disabled={key(d) === current}>{d.label}{key(d) === current ? ' (here now)' : ''}</option>
					{/each}
				</select>
			</div>
		</form>
	{:else if kind === 'delete' && target}
		<form method="POST" action="/drive?/delete" use:enhance={submit} id="drive-dialog-form">
			{#if target.type === 'file'}<input type="hidden" name="id" value={target.id} />{:else}<input type="hidden" name="in" value={loc(target)} />{/if}
			{#if back}<input type="hidden" name="back" value={back} />{/if}
			{#if owner}
				<p>{target.type === 'file' ? `“${target.name}” is deleted for everyone in the workspace. This cannot be undone.` : `The folder “${target.name}” and every document in it are deleted for everyone in the workspace. This cannot be undone.`}</p>
			{:else}
				<p>Only the workspace owner ({ownerEmail}) can delete documents and folders.</p>
			{/if}
			{#if error}<p class="error-message">{error}</p>{/if}
		</form>
	{/if}
	{#snippet actions()}
		<button type="button" class="button text" onclick={() => (dialogOpen = false)}>Cancel</button>
		{#if kind === 'delete'}
			{#if owner}<button class="button danger" form="drive-dialog-form" disabled={busy}><Icon name="delete" />Delete</button>{/if}
		{:else if kind}
			<button class="button" form="drive-dialog-form" disabled={busy}>{kind === 'rename' ? 'Rename' : kind === 'move' ? 'Move' : 'Create'}</button>
		{/if}
	{/snippet}
</Dialog>
