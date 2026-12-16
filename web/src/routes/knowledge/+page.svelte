<script>
	import { formatBytes } from '#lib/plans.js';
	let { data } = $props();
	const date = (/** @type {number} */ t) => new Date(t * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
</script>

<svelte:head><title>Knowledge – uk-company cloud knowledge</title></svelte:head>

<h1 class="l">Company knowledge</h1>

{#if !data.cloud}
	<div class="notification"><div class="title">Important</div><div class="content">
		<p>This workspace is on the Free plan, so its knowledge stays on your computer in <code>~/.ukco</code> and is not uploaded.</p>
		<p><a href="/local">Open the knowledge on this computer</a>: ask Claude to “open my company knowledge”, or run <code>ukco local</code>, and this site reads it straight from your computer.</p>
		{#if data.owner}<p><a href="/pricing">Choose Starter or Pro</a> to keep it here and share it between your computers, Claude cloud sessions and the people in your workspace.</p>{/if}
	</div></div>
{/if}
{#if !data.cloud && !data.companies.length}
	<!-- nothing in the cloud -->
{:else}
	<form method="GET" role="search">
		<label for="q" class="label">Search your knowledge</label>
		<div class="search-row">
			<input class="input" id="q" name="q" type="search" value={data.q} placeholder="for example VAT, penalty, confirmation statement" />
			<button class="button">Search</button>
		</div>
	</form>

	{#if data.results}
		<h2 class="m">{data.results.length} {data.results.length === 1 ? 'result' : 'results'} for “{data.q}”</h2>
		<ul class="list">
			{#each data.results as r}
				<li><a href="/knowledge/{r.company}/{r.path}">{r.company} / {r.path}</a>{#if r.snippet}<br /><span class="small muted">{r.snippet}</span>{/if}</li>
			{/each}
		</ul>
		<hr class="section-break" />
	{/if}

	{#if data.companies.length}
		<table class="table">
			<thead><tr><th scope="col">Company</th><th scope="col" class="num">Files</th><th scope="col" class="num">Size</th><th scope="col">Last change</th></tr></thead>
			<tbody>
				{#each data.companies as c}
					<tr><td><a href="/knowledge/{c.company}">{c.company}</a></td><td class="num">{c.files}</td><td class="num">{formatBytes(c.bytes)}</td><td>{date(c.updated_at)}</td></tr>
				{/each}
			</tbody>
		</table>
	{:else}
		<div class="inset">Nothing uploaded yet.</div>
	{/if}
	{#if data.cloud}
		<h2 class="m">Push the knowledge on your computer to the cloud</h2>
		<p>In Claude Code, ask Claude to “sync my company knowledge to the cloud”, or run:</p>
		<pre>ukco cloud use {data.workspaceId}   # only if you belong to more than one workspace
ukco cloud push --all</pre>
		<p class="small muted">Files changed both on your computer and here are never overwritten: the cloud copy is kept beside yours to merge. You can still <a href="/local">open the knowledge on this computer</a> without uploading it.</p>
	{/if}
{/if}
