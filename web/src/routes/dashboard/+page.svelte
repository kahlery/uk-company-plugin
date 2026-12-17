<script>
	import Icon from '#lib/Icon.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import Deadlines from '#lib/kb/Deadlines.svelte';
	import Chip from '#lib/ui/Chip.svelte';
	import Meter from '#lib/ui/Meter.svelte';
	import EmptyState from '#lib/ui/EmptyState.svelte';
	import Command from '#lib/ui/Command.svelte';
	import AskClaude from '#lib/ui/AskClaude.svelte';
	import { formatBytes } from '#lib/plans.js';
	import { plural } from '#lib/format.js';
	let { data } = $props();

	const INSTALL_URL = 'https://github.com/kahlery/uk-company-plugin#installation';
	const cloud = $derived(data.plan.cloud);
	const storageOver = $derived(cloud && data.usage.bytes > data.plan.storageBytes);
</script>

<svelte:head><title>Home – uk-company cloud knowledge</title></svelte:head>

<PageHeader title={data.ws.name} icon="home" area="home" lede="Signed in as {data.email}">
	{#snippet meta()}
		<Chip tone="info" icon={cloud ? 'cloud' : 'computer'} small>{data.plan.name} plan</Chip>
		<Chip tone="neutral" icon={data.ws.owner ? 'verified_user' : 'groups'} small>{data.ws.owner ? 'Owner' : `${data.ws.manager ? 'Admin' : 'Member'} · owned by ${data.ws.owner_email}`}</Chip>
	{/snippet}
	{#snippet actions()}
		<a class="button" href="/knowledge"><Icon name="menu_book" />Open knowledge</a>
	{/snippet}
</PageHeader>

{#if storageOver || data.seats.over}
	<div class="notification warn" role="note">
		<div class="title">This workspace is over its plan’s limits</div>
		<p>{storageOver ? 'The cloud knowledge is bigger than the plan allows, so the plugin cannot upload more. ' : ''}{data.seats.over ? `It has ${data.seats.used} people but the plan allows ${data.seats.limit}, so nobody new can be invited. ` : ''}Everything stays readable.</p>
		{#if data.ws.owner}<div class="button-group"><a class="button tonal small" href="/pricing">Compare plans</a></div>{/if}
	</div>
{/if}

{#if data.companies.length}
	<section aria-labelledby="next-title">
		<div class="section-head"><h2 id="next-title">Coming up</h2>{#if data.upcoming.length}<span class="small muted">Next deadlines across your companies</span>{/if}</div>
		{#if data.upcoming.length}
			<Deadlines items={data.upcoming} linkCompany />
		{:else}
			<p class="muted">No upcoming deadlines in the calendar files. Ask Claude to “export my deadlines to a calendar file”, then sync.</p>
		{/if}
	</section>
{/if}

<section class="section" aria-labelledby="companies-title" data-area="knowledge">
	<div class="section-head">
		<h2 id="companies-title">Companies</h2>
		{#if data.companies.length}<a href="/knowledge">All knowledge</a>{/if}
	</div>
	{#if data.companies.length}
		<ul class="company-list">
			{#each data.companies as c (c.company)}
				<li>
					<a class="company-row" href="/knowledge/{c.company}">
						<span class="row-icon"><Icon name="apartment" /></span>
						<span class="row-main">
							<span class="row-title">{c.name}</span>
							<span class="row-sub">{c.number ? `Company ${c.number} · ` : ''}{plural(c.files, 'file')}</span>
						</span>
						{#if c.openActions}<Chip tone="warning" small icon="check_circle">{plural(c.openActions, 'open action')}</Chip>{/if}
						<Icon name="chevron_right" />
					</a>
				</li>
			{/each}
		</ul>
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

<section class="section" aria-labelledby="summary-title">
	<div class="section-head"><h2 id="summary-title">Workspace at a glance</h2></div>
	<div class="summary-tiles">
		<a class="summary-tile" href="/workspace" data-area="workspace">
			<span class="row-icon"><Icon name="groups" /></span>
			<span class="label">People</span>
			<span class="value">{data.seats.used} of {data.seats.limit} {data.seats.limit === 1 ? 'seat' : 'seats'}</span>
			<Meter value={data.seats.used} max={data.seats.limit} label="People" text="{data.seats.used} of {data.seats.limit} seats" over={data.seats.over} />
		</a>
		<a class="summary-tile" href={cloud ? '/knowledge' : '/local'} data-area="knowledge">
			<span class="row-icon"><Icon name="storage" /></span>
			<span class="label">Cloud knowledge</span>
			{#if cloud}
				<span class="value">{formatBytes(data.usage.bytes)} of {formatBytes(data.plan.storageBytes)}</span>
				<Meter value={data.usage.bytes} max={data.plan.storageBytes} label="Cloud storage" text="{formatBytes(data.usage.bytes)} of {formatBytes(data.plan.storageBytes)}" over={storageOver} />
			{:else}
				<span class="value">On your computer</span>
			{/if}
		</a>
		<a class="summary-tile" href={data.drive.included || data.drive.files || !data.ws.owner ? '/drive' : '/pricing'} data-area="drive">
			<span class="row-icon"><Icon name="hard_drive" /></span>
			<span class="label">UK Company Drive</span>
			{#if data.drive.included}
				<span class="value">{formatBytes(data.drive.used)} of {formatBytes(data.drive.limit)}</span>
				<Meter value={data.drive.used} max={data.drive.limit} label="Drive" text="{formatBytes(data.drive.used)} of {formatBytes(data.drive.limit)}" over={data.drive.over} />
			{:else}
				<span class="value">{data.drive.files ? `${formatBytes(data.drive.used)}, uploads off` : 'With Starter and Pro'}</span>
			{/if}
		</a>
		<a class="summary-tile" href="/account?tab=plugins" data-area="account">
			<span class="row-icon"><Icon name="devices" /></span>
			<span class="label">Connected plugins</span>
			<span class="value">{data.tokens.length ? `${data.tokens.length} connected` : 'None yet'}</span>
		</a>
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
