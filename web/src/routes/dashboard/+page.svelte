<script>
	import Icon from '#lib/Icon.svelte';
	import Card from '#lib/ui/Card.svelte';
	import Chip from '#lib/ui/Chip.svelte';
	import Meter from '#lib/ui/Meter.svelte';
	import EmptyState from '#lib/ui/EmptyState.svelte';
	import Command from '#lib/ui/Command.svelte';
	import AskClaude from '#lib/ui/AskClaude.svelte';
	import { formatBytes } from '#lib/plans.js';
	import { dateShort, dateTime, dayParts, daysLeft, plural } from '#lib/format.js';
	let { data } = $props();

	const INSTALL_URL = 'https://github.com/kahlery/uk-company-plugin#installation';
	const cloud = $derived(data.plan.cloud);
	const storageOver = $derived(cloud && data.usage.bytes > data.plan.storageBytes);
	const lastSync = $derived(data.companies.reduce((n, c) => Math.max(n, c.updated_at), 0));
	const canInvite = $derived(data.ws.manager && data.seats.canInvite);
</script>

<svelte:head><title>Home – uk-company cloud knowledge</title></svelte:head>

<header class="page-header">
	<div>
		<span class="eyebrow">Signed in as {data.email}</span>
		<h1 class="l">{data.ws.name}</h1>
		<div class="chip-row">
			<Chip tone={cloud ? 'cloud' : 'local'} icon={cloud ? 'cloud' : 'computer'}>{data.plan.name} plan</Chip>
			<Chip tone="neutral" icon={data.ws.owner ? 'verified_user' : 'groups'}>{data.ws.owner ? 'Owner' : `${data.ws.manager ? 'Admin' : 'Member'} · owned by ${data.ws.owner_email}`}</Chip>
		</div>
	</div>
	<div class="actions">
		<a class="button" href="/knowledge"><Icon name="menu_book" />Open knowledge</a>
	</div>
</header>

{#if storageOver || data.seats.over}
	<div class="notification warn" role="note">
		<div class="title">This workspace is over its plan’s limits</div>
		<p>{storageOver ? 'The cloud knowledge is bigger than the plan allows, so the plugin cannot upload more. ' : ''}{data.seats.over ? `It has ${data.seats.used} people but the plan allows ${data.seats.limit}, so nobody new can be invited. ` : ''}Everything stays readable.</p>
		{#if data.ws.owner}<div class="button-group"><a class="button tonal small" href="/pricing">Compare plans</a></div>{/if}
	</div>
{/if}

<div class="stat-grid">
	<Card title="Workspace" icon="groups">
		<Meter value={data.seats.used} max={data.seats.limit} label="People" text="{data.seats.used} of {data.seats.limit} {data.seats.limit === 1 ? 'seat' : 'seats'}" over={data.seats.over} />
		<p class="small muted">{data.seats.pending ? `${plural(data.seats.pending, 'invite')} waiting to be accepted.` : data.seats.limit <= 1 ? 'The Free plan is for one person.' : 'Members share this workspace’s knowledge.'}</p>
		{#snippet actions()}
			{#if canInvite}<a class="button tonal small" href="/workspace?invite=1"><Icon name="person_add" />Invite people</a>{/if}
			<a class="button text small" href="/workspace">Manage</a>
		{/snippet}
	</Card>
	<Card title="Cloud storage" icon="storage">
		{#if cloud}
			<Meter value={data.usage.bytes} max={data.plan.storageBytes} label="Used" text="{formatBytes(data.usage.bytes)} of {formatBytes(data.plan.storageBytes)}" over={storageOver} />
			<p class="small muted">{plural(data.usage.companies.length, 'company', 'companies')} of {data.plan.companies}, {plural(data.usage.files, 'file')}.{lastSync ? ` Last change ${dateTime(lastSync)}.` : ''}</p>
		{:else}
			<p class="big">On your computer</p>
			<p class="small muted">The Free plan keeps knowledge in <code>~/.ukco</code> and never uploads it. You can still read it here.</p>
		{/if}
		{#snippet actions()}
			{#if cloud}
				<a class="button text small" href="/knowledge">Browse</a>
			{:else}
				<a class="button tonal small" href="/local"><Icon name="computer" />Open local knowledge</a>
				{#if data.ws.owner}<a class="button text small" href="/pricing">Choose a plan</a>{/if}
			{/if}
		{/snippet}
	</Card>
	<Card title="UK Company Drive" icon="hard_drive">
		{#if data.drive.included}
			<Meter value={data.drive.used} max={data.drive.limit} label="Drive" text="{formatBytes(data.drive.used)} of {formatBytes(data.drive.limit)}" over={data.drive.over} />
			<p class="small muted">{data.recentDocs.length ? `${plural(data.drive.files, 'document')}. Latest: ${data.recentDocs[0].name}.` : 'Letters, receipts and statements, kept for the whole workspace.'}</p>
		{:else if data.drive.files}
			<p class="big">{formatBytes(data.drive.used)}</p>
			<p class="small muted">The {data.plan.name} plan has no Drive. Documents stay readable; uploads are off.</p>
		{:else}
			<p class="big">Not on Free</p>
			<p class="small muted">Starter and Pro keep the company’s letters, receipts and statements in one place for everyone in the workspace.</p>
		{/if}
		{#snippet actions()}
			{#if data.drive.included || data.drive.files}
				<a class="button tonal small" href="/drive"><Icon name="hard_drive" />Open the Drive</a>
			{:else if data.ws.owner}
				<a class="button text small" href="/pricing">Compare plans</a>
			{:else}
				<a class="button text small" href="/drive">Learn more</a>
			{/if}
		{/snippet}
	</Card>
	<Card title="Connected plugins" icon="devices">
		{#if data.tokens.length}
			<p class="big">{data.tokens.length}</p>
			<p class="small muted">Last used: {data.tokens[0].name}, {data.tokens[0].last_used_at ? dateShort(data.tokens[0].last_used_at) : 'not yet'}.</p>
		{:else}
			<p class="big">None yet</p>
			<p class="small muted">Run <code>/uk-company:setup</code> in Claude Code and approve the sign-in it opens.</p>
		{/if}
		{#snippet actions()}
			<a class="button text small" href="/account#plugins">{data.tokens.length ? 'Manage' : 'How to connect'}</a>
		{/snippet}
	</Card>
</div>

<section class="section" aria-labelledby="companies-title">
	<div class="section-head">
		<h2 id="companies-title">Companies</h2>
		{#if data.companies.length}<a href="/knowledge">All knowledge</a>{/if}
	</div>
	{#if data.companies.length}
		<div class="card-grid two">
			{#each data.companies as c (c.company)}
				<a class="card company-card" href="/knowledge/{c.company}">
					<div class="head">
						<span class="row-icon"><Icon name="apartment" /></span>
						<div style="min-width: 0">
							<div class="name">{c.name}</div>
							<div class="num">{c.number ? `Company number ${c.number}` : c.company}</div>
						</div>
					</div>
					{#if c.next}
						{@const p = dayParts(c.next.date)}
						<div class="next">
							<span class="date-badge" aria-hidden="true"><b>{p.d}</b><span>{p.m}</span></span>
							<div>
								<div class="when">Next deadline · {daysLeft(c.next.days_left)}</div>
								<div class="what">{c.next.title}</div>
							</div>
						</div>
					{:else}
						<div class="next">
							<span class="date-badge" aria-hidden="true"><Icon name="event" /></span>
							<div class="what muted">{c.hasCalendar ? 'No upcoming deadline in the calendar file.' : 'No calendar file yet. Ask Claude to “export my deadlines to a calendar file”, then sync.'}</div>
						</div>
					{/if}
					<div class="foot">
						<span>{plural(c.files, 'file')} · {formatBytes(c.bytes)}</span>
						<span>Synced {dateTime(c.updated_at)}</span>
						{#if c.openActions}<span>{plural(c.openActions, 'open action')}</span>{/if}
					</div>
				</a>
			{/each}
		</div>
	{:else if cloud}
		<EmptyState icon="cloud_upload" title="Push your company knowledge">
			<p>Nothing is in this workspace yet. In Claude Code, ask Claude to sync, or run the command.</p>
			<AskClaude text="sync my company knowledge to the cloud" />
			<Command text="ukco cloud push --all" />
			{#snippet actions()}
				<a class="button outlined" href={INSTALL_URL}><Icon name="download" />Install the plugin</a>
			{/snippet}
		</EmptyState>
	{:else}
		<EmptyState icon="computer" title="Your knowledge is on your computer">
			<p>On the Free plan nothing is uploaded. Start <code>ukco local</code> and this site reads your companies straight from your computer.</p>
			<AskClaude text="open my company knowledge" />
			{#snippet actions()}
				<a class="button" href="/local"><Icon name="computer" />Open local knowledge</a>
				{#if data.ws.owner}<a class="button outlined" href="/pricing">Compare plans</a>{/if}
			{/snippet}
		</EmptyState>
	{/if}
</section>

<section class="section" aria-labelledby="quick-title">
	<div class="section-head"><h2 id="quick-title">Quick actions</h2></div>
	<div class="quick">
		<a href="/knowledge"><Icon name="search" />Search knowledge</a>
		<a href="/local"><Icon name="computer" />Open knowledge on this computer</a>
		{#if canInvite}<a href="/workspace?invite=1"><Icon name="person_add" />Invite someone</a>{/if}
		{#if data.ws.owner}<a href={cloud ? '/account#plan' : '/pricing'}><Icon name={cloud ? 'payments' : 'sell'} />{cloud ? 'Plan and billing' : 'Choose a plan'}</a>{/if}
		<a href={INSTALL_URL}><Icon name="download" />Install the plugin</a>
	</div>
</section>

{#if !data.tokens.length}
	<section class="section" aria-labelledby="start-title">
		<div class="section-head"><h2 id="start-title">Get started</h2></div>
		<ol class="steps">
			<li><h3>Install the plugin</h3><p>In Claude Code, add the marketplace and install <code>uk-company</code>. <a href={INSTALL_URL}>Installation steps</a>.</p></li>
			<li><h3>Run setup</h3><p>Run <code>/uk-company:setup</code> and give your company number. It builds the profile and the deadlines.</p></li>
			<li><h3>Approve the sign-in</h3><p>Setup opens this website with a code. Check it matches and approve.</p></li>
			<li><h3>Read it here</h3><p>On Free, open the knowledge on this computer. On Starter or Pro, it syncs to this workspace.</p></li>
		</ol>
	</section>
{/if}
