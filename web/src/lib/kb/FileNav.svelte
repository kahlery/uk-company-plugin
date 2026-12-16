<script>
	// The files of one company, grouped by folder, with a filter. Used for cloud knowledge and for /local.
	import { onMount } from 'svelte';
	import Icon from '../Icon.svelte';
	import { fileIcon } from '../format.js';
	import { groupByFolder } from '../viewer.js';
	/** @type {{ files: { path: string, size: number, updated_at: number }[], href: (path: string) => string, current?: string | null,
	 *   title: string, sub?: string, overviewHref: string, backHref: string, backLabel: string, overviewCurrent?: boolean }} */
	let { files, href, current = null, title, sub, overviewHref, backHref, backLabel, overviewCurrent = false } = $props();
	let q = $state('');
	let mounted = $state(false);
	onMount(() => (mounted = true));
	const shown = $derived(q.trim() ? files.filter((f) => f.path.toLowerCase().includes(q.trim().toLowerCase())) : files);
	// Top-level files first, then each folder.
	const groups = $derived(groupByFolder([...shown].sort((a, b) => Number(a.path.includes('/')) - Number(b.path.includes('/')) || a.path.localeCompare(b.path))));
</script>

<div class="kb-side-head">
	<a class="icon-button" href={backHref} title={backLabel}><Icon name="arrow_back" /><span class="visually-hidden">{backLabel}</span></a>
	<span class="title">{title}</span>
</div>
<ul class="nav-list">
	<li>
		<a class="nav-link" href={overviewHref} aria-current={overviewCurrent ? 'page' : undefined}>
			<Icon name="apartment" /><span class="text"><span>Overview</span>{#if sub}<span class="sub">{sub}</span>{/if}</span>
		</a>
	</li>
</ul>
{#if mounted && files.length > 6}
	<div class="search-field compact" style="margin-top: 8px">
		<label for="file-filter" class="visually-hidden">Filter files</label>
		<input id="file-filter" class="input" type="search" placeholder="Filter files" autocomplete="off" bind:value={q} />
	</div>
{/if}
{#each groups as [dir, list] (dir)}
	<div class="nav-group">
		<div class="nav-group-label"><Icon name={dir ? 'folder' : 'folder_open'} />{dir ? dir + '/' : 'Company folder'}</div>
		<ul class="nav-list">
			{#each list as f (f.path)}
				<li>
					<a class="nav-link" href={href(f.path)} aria-current={current === f.path ? 'page' : undefined}>
						<Icon name={fileIcon(f.path)} /><span class="text"><span>{f.path.slice(dir ? dir.length + 1 : 0)}</span></span>
					</a>
				</li>
			{/each}
		</ul>
	</div>
{:else}
	<p class="nav-empty" role="status">{q ? `No file matches “${q}”.` : 'No files yet.'}</p>
{/each}
