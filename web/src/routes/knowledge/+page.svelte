<script>
	import Icon from '#lib/Icon.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import Chip from '#lib/ui/Chip.svelte';
	import StatusChip from '#lib/ui/StatusChip.svelte';
	import EmptyState from '#lib/ui/EmptyState.svelte';
	import AskClaude from '#lib/ui/AskClaude.svelte';
	import Command from '#lib/ui/Command.svelte';
	import { formatBytes } from '#lib/plans.js';
	import { dateTime, dayParts, daysLeft, plural, urgency } from '#lib/format.js';
	let { data } = $props();
	const names = $derived(Object.fromEntries(data.companies.map((c) => [c.company, c.name])));
</script>

<svelte:head><title>{data.q ? `“${data.q}” – ` : ''}Knowledge – uk-company cloud knowledge</title></svelte:head>

{#snippet search()}
	<form method="GET" role="search" action="/knowledge" class="search-row" style="max-width: none; margin-bottom: 24px">
		<div class="search-field">
			<label for="q" class="visually-hidden">Search your knowledge</label>
			<input class="input" id="q" name="q" type="search" value={data.q} placeholder="Search, for example VAT, penalty, confirmation statement" />
		</div>
		<button class="button tonal">Search</button>
	</form>
{/snippet}

{#if !data.companies.length}
	<PageHeader title="Company knowledge" icon="menu_book" area="knowledge" eyebrow={data.workspaceName} lede="Profiles, deadlines, bookkeeping and the facts from official letters, for each company." />
	{#if data.cloud}
		<EmptyState icon="cloud_upload" title="Nothing in this workspace yet">
			<p>Push the knowledge the plugin keeps on your computer. In Claude Code, ask Claude, or run the commands.</p>
			<AskClaude text="sync my company knowledge to the cloud" />
			<Command text={`ukco cloud use ${data.workspaceId}\nukco cloud push --all`} />
			<p class="small">Files changed both on your computer and here are never overwritten: the cloud copy is kept beside yours to merge.</p>
			{#snippet actions()}<a class="button outlined" href="/local"><Icon name="computer" />Open the knowledge on this computer</a>{/snippet}
		</EmptyState>
	{:else}
		<EmptyState icon="computer" title="Your knowledge stays on your computer">
			<p>This workspace is on the Free plan, so its knowledge is kept in <code>~/.ukco</code> and never uploaded. You can still read it here, straight from your computer.</p>
			<AskClaude text="open my company knowledge" />
			{#snippet actions()}
				<a class="button" href="/local"><Icon name="computer" />Open the knowledge on this computer</a>
				{#if data.owner}<a class="button outlined" href="/pricing">Compare cloud plans</a>{/if}
			{/snippet}
		</EmptyState>
	{/if}
{:else}
	<PageHeader title="Company knowledge" icon="menu_book" area="knowledge" eyebrow={data.workspaceName} lede="Search everything the plugin keeps, or open a company.">
		{#snippet meta()}
			<StatusChip where="cloud" small />
			<Chip tone="neutral" small icon="apartment">{plural(data.companies.length, 'company', 'companies')}</Chip>
		{/snippet}
		{#snippet actions()}
			<details class="info-pop">
				<summary class="icon-button" aria-label="How knowledge gets here" title="How knowledge gets here"><Icon name="info" /></summary>
				<div class="pop">
					<h2>Keeping it up to date</h2>
					<p>Ask Claude to “sync my company knowledge to the cloud”, or run <code>ukco cloud push --all</code>. Files changed on both sides are never overwritten.</p>
				</div>
			</details>
		{/snippet}
	</PageHeader>
	{#if !data.cloud}
		<div class="notification warn" role="note">
			<div class="title">Read-only: this workspace is on the Free plan</div>
			<p>The plugin cannot upload more here. You can read and download what is here, or <a href="/local">open the knowledge on this computer</a>.</p>
		</div>
	{/if}
	{@render search()}
	{#if data.results}
		<section aria-labelledby="results-title">
			<div class="section-head"><h2 id="results-title" role="status">{plural(data.results.length, 'result')} for “{data.q}”</h2><a href="/knowledge">Clear</a></div>
			{#if data.results.length}
				<div class="card flush">
					<ul class="rows">
						{#each data.results as r (r.company + r.path)}
							<li>
								<a class="row" href="/knowledge/{r.company}/{r.path}">
									<span class="row-icon"><Icon name="article" /></span>
									<span class="row-main">
										<span class="row-title">{r.path}</span>
										<span class="row-sub" style="display: block">{names[r.company] ?? r.company}{r.snippet ? ` · ${r.snippet}` : ''}</span>
									</span>
								</a>
							</li>
						{/each}
					</ul>
				</div>
			{:else}
				<p class="muted">Nothing matches. Try a shorter word, such as “VAT” or “accounts”.</p>
			{/if}
		</section>
	{:else}
		<h2 class="visually-hidden">Companies</h2>
		<div class="card-grid two" style="grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr))">
			{#each data.companies as c (c.company)}
				<a class="card company-card" href="/knowledge/{c.company}">
					<div class="head">
						<span class="row-icon company-tile"><Icon name="apartment" /></span>
						<div style="min-width: 0">
							<div class="name">{c.name}</div>
							<div class="num">{c.number ? `Company number ${c.number}` : c.company}</div>
						</div>
					</div>
					{#if c.next}
						{@const p = dayParts(c.next.date)}
						<div class="next">
							<span class="date-badge {urgency(c.next.days_left)}" aria-hidden="true"><b>{p.d}</b><span>{p.m}</span></span>
							<div><div class="when">Next deadline · {daysLeft(c.next.days_left)}</div><div class="what">{c.next.title}</div></div>
						</div>
					{/if}
					<div class="foot">
						<span>{plural(c.files, 'file')} · {formatBytes(c.bytes)}</span>
						<span>Synced {dateTime(c.updated_at)}</span>
						{#if c.openActions}<span class="chip small warning">{plural(c.openActions, 'open action')}</span>{/if}
					</div>
				</a>
			{/each}
		</div>
	{/if}
{/if}
