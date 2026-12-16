<script>
	import { formatBytes } from '#lib/plans.js';
	let { data, form } = $props();

	const date = (/** @type {number | null} */ t) =>
		t ? new Date(t * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Never';
	const pct = $derived(data.plan.storageBytes ? Math.min(100, (data.usage.bytes / data.plan.storageBytes) * 100) : 0);
	const over = $derived(data.plan.cloud ? data.usage.bytes > data.plan.storageBytes || data.usage.companies.length > data.plan.companies : data.usage.files > 0);
</script>

<svelte:head><title>Your account – uk-company cloud knowledge</title></svelte:head>

{#if form?.error}
	<div class="error-summary" role="alert"><h2>There is a problem</h2><p>{form.error}</p></div>
{/if}
{#if form?.revoked}
	<div class="notification success" role="alert"><div class="title">Success</div><div class="content"><p>The plugin sign-in was removed.</p></div></div>
{/if}

<span class="caption">{data.email}</span>
<h1 class="l">Your account</h1>

{#if over}
	<div class="warning-text"><span class="icon" aria-hidden="true">!</span>
		<span>This workspace’s cloud knowledge is over the {data.plan.name} plan’s limits. You can still read and download it, but the plugin cannot upload more until you choose a bigger plan or remove files.</span>
	</div>
{/if}

<h2 class="m">Plan</h2>
<dl class="summary-list">
	<div><dt>Workspace</dt><dd>{data.workspace.name}</dd><dd class="actions"><a href="/workspace">Manage<span class="visually-hidden"> workspace</span></a></dd></div>
	{#if data.workspace.owner}
		<div><dt>Plan</dt><dd>{data.plan.name} ({data.plan.price}{data.plan.period ? ' ' + data.plan.period : ''})</dd><dd class="actions"><a href="/pricing">Change<span class="visually-hidden"> plan</span></a></dd></div>
	{:else}
		<div><dt>Plan</dt><dd>{data.plan.name}, paid by the owner {data.workspace.owner_email}</dd><dd class="actions"></dd></div>
	{/if}
	<div><dt>People</dt><dd>{data.plan.seats <= 1 ? 'Just you' : `Up to ${data.plan.seats}`}</dd><dd class="actions"></dd></div>
	{#if data.status}<div><dt>Subscription</dt><dd>{#if data.status === 'canceled'}Ended{:else if data.cancelAt}Cancelled: ends on {date(data.cancelAt)}{:else}{data.status}{data.periodEnd ? `, renews on ${date(data.periodEnd)}` : ''}{/if}</dd><dd class="actions"></dd></div>{/if}
	<div><dt>Cloud storage</dt><dd>{data.plan.cloud ? `${formatBytes(data.usage.bytes)} of ${formatBytes(data.plan.storageBytes)}` : 'Not included: knowledge stays on your computer'}</dd><dd class="actions"></dd></div>
	<div><dt>Companies in the cloud</dt><dd>{data.usage.companies.length}{data.plan.cloud ? ` of ${data.plan.companies}` : ''}</dd><dd class="actions"></dd></div>
</dl>
{#if data.plan.cloud}
	<div class="meter" class:over aria-hidden="true"><div style="width: {pct}%"></div></div>
	<p class="small muted">{pct.toFixed(0)}% of your knowledge limit used.</p>
{/if}
{#if data.hasBilling}
	<form method="POST" action="?/billing"><button class="button secondary">Manage billing and invoices</button></form>
{:else if !data.plan.cloud && data.workspace.owner}
	<a class="button" href="/pricing">Choose a cloud plan</a>
{/if}

<h2 class="m">Connected plugins</h2>
<p>Each computer or Claude cloud session you approve gets its own sign-in. Remove one you no longer use.</p>
{#if data.tokens.length}
	<table class="table">
		<thead><tr><th scope="col">Name</th><th scope="col">Approved</th><th scope="col">Last used</th><th scope="col"><span class="visually-hidden">Action</span></th></tr></thead>
		<tbody>
			{#each data.tokens as t}
				<tr>
					<td>{t.name}</td><td>{date(t.created_at)}</td><td>{date(t.last_used_at)}</td>
					<td class="num"><form method="POST" action="?/revoke"><input type="hidden" name="id" value={t.id} /><button class="link-button">Remove<span class="visually-hidden"> {t.name}</span></button></form></td>
				</tr>
			{/each}
		</tbody>
	</table>
{:else}
	<div class="inset">No plugin is connected yet. Run <code>/uk-company:setup</code> in Claude Code: it opens this site so you can approve it.</div>
{/if}

<h2 class="m">Companies</h2>
{#if data.companies.length}
	<ul class="list">
		{#each data.companies as c}<li><a href="/knowledge/{c.company}">{c.company}</a>: {c.files} files, {formatBytes(c.bytes)}</li>{/each}
	</ul>
{:else}
	<p class="muted">No company knowledge in the cloud yet.</p>
{/if}
