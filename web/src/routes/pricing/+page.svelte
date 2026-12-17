<script>
	import Icon from '#lib/Icon.svelte';
	import { formatBytes, seatsLabel } from '#lib/plans.js';
	let { data, form } = $props();

	/** @type {{ label: string, values: (string | boolean)[] }[]} */
	const rows = $derived([
		{ label: 'Price', values: data.plans.map((p) => `${p.price}${p.period ? ' ' + p.period : ''}`) },
		{ label: 'People in the workspace', values: data.plans.map((p) => String(p.seats)) },
		{ label: 'Companies in the cloud', values: data.plans.map((p) => (p.cloud ? String(p.companies) : false)) },
		{ label: 'Cloud storage', values: data.plans.map((p) => (p.cloud ? formatBytes(p.storageBytes) : false)) },
		{ label: 'UK Company Drive (documents, up to 100 MB each)', values: data.plans.map((p) => (p.driveBytes ? formatBytes(p.driveBytes) : false)) },
		{ label: 'Every plugin skill and calculator', values: data.plans.map(() => true) },
		{ label: 'Read your knowledge here, from your computer', values: data.plans.map(() => true) },
		{ label: 'Sync between computers and Claude cloud sessions', values: data.plans.map((p) => p.cloud) },
		{ label: 'Share knowledge with people you invite', values: data.plans.map((p) => p.seats > 1) },
		{ label: 'Search your knowledge on the website', values: data.plans.map((p) => p.cloud) }
	]);
	const switchForm = $derived(form?.switchable || data.foreign);
</script>

<svelte:head><title>Plans – uk-company cloud knowledge</title></svelte:head>

<header class="pricing-head">
	<h1>Choose a plan</h1>
	<p class="lead">Free keeps your knowledge on your computer. A cloud plan shares it with every computer, Claude session and person in your workspace.</p>
</header>

{#if switchForm}
	<div class={form?.error ? 'error-summary' : 'notification'} role={form?.error ? 'alert' : 'note'}>
		<h2 class="title" style="margin: 0 0 8px; font: var(--md-sys-typescale-title-medium)">{form?.error ? 'There is a problem' : `You are in ${data.foreign?.owner_email ?? 'someone else'}’s workspace`}</h2>
		<p>{form?.error ?? 'Its plan belongs to its owner. A plan you choose here is for your own workspace, so switch to it first.'}</p>
		{#if data.personalId}
			<form method="POST" action="/workspace?/switch" class="button-group">
				<input type="hidden" name="id" value={data.personalId} /><input type="hidden" name="back" value="/pricing" />
				<button class="button small"><Icon name="swap_horiz" />Switch to your workspace</button>
			</form>
		{/if}
	</div>
{:else if form?.error && !form?.admin}
	<div class="error-summary" role="alert"><h2>There is a problem</h2><p>{form.error}</p></div>
{/if}

{#if data.admin}
	<div class="notification" role="note">
		<h2 class="title" style="margin: 0 0 8px; font: var(--md-sys-typescale-title-medium)">You are an administrator</h2>
		<p>You are an administrator: set your plan on the <a href="/account?tab=admin">Account page</a>. Plans are not bought through checkout for administrator accounts.</p>
	</div>
{/if}

<div class="plans">
	{#each data.plans as plan (plan.id)}
		{@const mine = data.current === plan.id}
		<section class="plan tier-{plan.id}" class:current={mine} class:featured={plan.id === 'pro'} aria-labelledby="plan-{plan.id}">
			{#if mine}<span class="chip small success badge"><Icon name="check" size={16} />Your plan</span>{:else if plan.id === 'pro'}<span class="chip small badge best">Most included</span>{/if}
			<h2 id="plan-{plan.id}">{plan.name}</h2>
			<p class="price">{plan.price} {#if plan.period}<span>{plan.period}</span>{/if}</p>
			<p class="plan-summary">{plan.summary}</p>
			<ul class="plan-facts">
				<li><Icon name="groups" size={20} />{seatsLabel(plan)}</li>
				<li><Icon name="apartment" size={20} />{plan.cloud ? (plan.companies === 1 ? '1 company in the cloud' : `Up to ${plan.companies} companies`) : 'Knowledge stays on your computer'}</li>
				<li><Icon name="hard_drive" size={20} />{plan.driveBytes ? `${formatBytes(plan.driveBytes)} UK Company Drive` : 'No Drive'}</li>
			</ul>
			{#if mine}
				<p class="current-note"><Icon name="check_circle" size={20} />You are on this plan</p>
			{:else if data.admin}
				<a class="button tonal" href="/account?tab=admin"><Icon name="settings" />Set on the Account page</a>
			{:else if plan.id === 'free'}
				{#if !data.current}<a class="button tonal" href="/create-account">Create a free account</a>{:else}<p class="current-note muted">Cancel a paid plan on the Account page</p>{/if}
			{:else}
				<form method="POST" action="?/checkout">
					<input type="hidden" name="plan" value={plan.id} />
					<button class="button">{data.current && data.current !== 'free' ? `Switch to ${plan.name}` : `Choose ${plan.name}`}</button>
				</form>
			{/if}
		</section>
	{/each}
</div>

<p class="small muted" style="text-align: center; max-width: 52em; margin: 0 auto">Plans renew every month until you cancel. If you are a consumer, you have 14 days to cancel and get a refund for the unused part. See the <a href="/terms#cancelling">Terms</a>.</p>

<section class="section" aria-labelledby="compare-title">
	<div class="section-head"><h2 id="compare-title">Compare plans</h2></div>
	<!-- svelte-ignore a11y_no_noninteractive_tabindex (a scrollable region must be reachable by keyboard) -->
	<div class="compare-wrap" tabindex="0" role="region" aria-labelledby="compare-title">
		<table class="compare">
			<thead><tr><th scope="col">Feature</th>{#each data.plans as p}<th scope="col" class="col-{p.id}">{p.name}</th>{/each}</tr></thead>
			<tbody>
				{#each rows as r}
					<tr>
						<th scope="row">{r.label}</th>
						{#each r.values as v, i}
							{#if v === true}<td class="yes col-{data.plans[i].id}"><Icon name="check" /><span class="visually-hidden">Included</span></td>
							{:else if v === false}<td class="no col-{data.plans[i].id}"><span aria-hidden="true">–</span><span class="visually-hidden">Not included</span></td>
							{:else}<td class="col-{data.plans[i].id}">{v}</td>{/if}
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</section>

<section class="section" aria-labelledby="faq-title">
	<div class="section-head"><h2 id="faq-title">Questions about plans</h2></div>
	<div class="faq" style="margin-top: 0">
		<details>
			<summary>Who counts as a person in the workspace?</summary>
			<p>Everyone who has joined, including the owner, and every invite link that has not been used, revoked or expired. Invite people on the <a href="/workspace">Workspace</a> page.</p>
		</details>
		<details>
			<summary>What do members get?</summary>
			<p>Members read the workspace’s company knowledge on this site and in Claude Code, and their plugin can add companies and files. The owner can make a member an admin: admins also invite and remove members and choose who gets the reminder emails. Only the owner manages the plan, billing and admins, and only the owner can delete cloud files.</p>
		</details>
		<details>
			<summary>What happens if I move to a smaller plan?</summary>
			<p>Everyone keeps access and the knowledge stays readable. While the workspace is over the new plan’s limits, nobody new can be invited and the plugin cannot upload more.</p>
		</details>
		<details>
			<summary>Can I cancel?</summary>
			<p>Yes, at any time on the Account page. Your cloud knowledge stays readable, and you can pull it back to your computer. See the <a href="/terms#cancelling">Terms</a> for refunds and your 14-day right to cancel.</p>
		</details>
		<details>
			<summary>How do I pay?</summary>
			<p>By card, through Stripe. Card numbers are never stored by uk-company. Invoices are in the billing page linked from your Account.</p>
		</details>
	</div>
</section>

<style>
	.pricing-head { margin: var(--space-2) 0 var(--space-6); padding: var(--space-6) var(--space-5); text-align: center; border-radius: var(--md-sys-shape-corner-extra-large-increased); background: var(--area-soft); }
	.pricing-head h1 { margin: 0 0 var(--space-3); font: var(--md-sys-typescale-display-small); font-weight: var(--md-sys-typescale-emphasized-weight); }
	.pricing-head .lead { margin: 0 auto; max-width: 52ch; font: var(--md-sys-typescale-body-large); color: var(--md-sys-color-on-surface-variant); }
	@media (max-width: 599px) { .pricing-head { padding: var(--space-5) var(--space-4); } .pricing-head h1 { font: var(--md-sys-typescale-headline-medium); } }
</style>
