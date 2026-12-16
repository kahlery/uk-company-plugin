<script>
	import { formatBytes } from '#lib/plans.js';
	let { data } = $props();
	const date = (/** @type {number} */ t) => new Date(t * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
</script>

<svelte:head><title>Knowledge – uk-company cloud knowledge</title></svelte:head>

<h1 class="l">Company knowledge</h1>

{#if !data.cloud && !data.companies.length}
	<div class="notification"><div class="title">Important</div><div class="content">
		<p>You are on the Free plan, so your knowledge stays on your computer in <code>~/.ukco</code> and is not uploaded.</p>
		<p><a href="/pricing">Choose Starter or Pro</a> to keep it here and share it between your computers and Claude cloud sessions.</p>
	</div></div>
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
		<div class="inset">Nothing uploaded yet. In Claude Code, ask Claude to “sync my company knowledge to the cloud”, or run <code>ukco cloud push</code>.</div>
	{/if}
{/if}
