<script>
	import { formatBytes } from '#lib/plans.js';
	let { data } = $props();
	const parts = $derived(data.path.split('/'));
	const when = $derived(new Date(data.updated_at * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }));
</script>

<svelte:head><title>{data.path} – {data.company} – uk-company cloud knowledge</title></svelte:head>

<ol class="breadcrumbs">
	<li><a href="/knowledge">Knowledge</a></li>
	<li><a href="/knowledge/{data.company}">{data.company}</a></li>
	{#each parts as p}<li>{p}</li>{/each}
</ol>

<p class="small muted">Version {data.version}, {formatBytes(data.size)}, changed {when}. <a href="/download/{data.company}/{data.path}" download>Download</a></p>

{#if data.view.kind === 'md'}
	<div class="doc">{@html data.view.html}</div>
{:else if data.view.kind === 'csv'}
	<div style="overflow-x: auto">
		<table class="table small">
			{#if data.view.rows.length}
				<thead><tr>{#each data.view.rows[0] as h}<th scope="col">{h}</th>{/each}</tr></thead>
			{/if}
			<tbody>
				{#each data.view.rows.slice(1) as r}<tr>{#each r as c}<td>{c}</td>{/each}</tr>{/each}
			</tbody>
		</table>
	</div>
{:else}
	<pre>{data.view.text}</pre>
{/if}
