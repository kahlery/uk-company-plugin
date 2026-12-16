<script>
	import { formatBytes } from '#lib/plans.js';
	let { data } = $props();
	const date = (/** @type {number} */ t) => new Date(t * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
	const groups = $derived.by(() => {
		/** @type {Map<string, typeof data.files>} */
		const m = new Map();
		for (const f of data.files) {
			const dir = f.path.includes('/') ? f.path.slice(0, f.path.lastIndexOf('/')) : '';
			m.set(dir, [...(m.get(dir) ?? []), f]);
		}
		return [...m.entries()];
	});
</script>

<svelte:head><title>{data.profile?.name ?? data.company} – uk-company cloud knowledge</title></svelte:head>

<ol class="breadcrumbs"><li><a href="/knowledge">Knowledge</a></li><li>{data.company}</li></ol>
<span class="caption">{data.profile?.number ? `Company number ${data.profile.number}` : 'Company'}</span>
<h1 class="l">{data.profile?.name ?? data.company}</h1>

{#if data.profile}
	<dl class="summary-list">
		{#if data.profile.ard}<div><dt>Year end (ARD)</dt><dd>{data.profile.ard}</dd></div>{/if}
		<div><dt>VAT registered</dt><dd>{data.profile.vat_registered ? 'Yes' : 'No'}</dd></div>
		<div><dt>PAYE registered</dt><dd>{data.profile.paye_registered ? 'Yes' : 'No'}</dd></div>
	</dl>
{/if}

{#if data.indexHtml}
	<h2 class="m">Knowledge index</h2>
	<div class="doc inset">{@html data.indexHtml}</div>
	<p class="small"><a href="/knowledge/{data.company}/knowledge/INDEX.md">Open the index</a> to follow its links.</p>
{/if}

<h2 class="m">Files</h2>
{#each groups as [dir, files]}
	<table class="table">
		<caption class="small">{dir ? dir + '/' : 'Company folder'}</caption>
		<thead><tr><th scope="col">File</th><th scope="col" class="num">Size</th><th scope="col">Changed</th></tr></thead>
		<tbody>
			{#each files as f}
				<tr><td><a href="/knowledge/{data.company}/{f.path}">{f.path.slice(dir ? dir.length + 1 : 0)}</a></td><td class="num">{formatBytes(f.size)}</td><td>{date(f.updated_at)}</td></tr>
			{/each}
		</tbody>
	</table>
{/each}
