<script>
	import Icon from '#lib/Icon.svelte';
	import Breadcrumbs from '#lib/ui/Breadcrumbs.svelte';
	import StatusChip from '#lib/ui/StatusChip.svelte';
	import Chip from '#lib/ui/Chip.svelte';
	import Deadlines from '#lib/kb/Deadlines.svelte';
	import EmptyState from '#lib/ui/EmptyState.svelte';
	import AskClaude from '#lib/ui/AskClaude.svelte';
	import { formatBytes } from '#lib/plans.js';
	import { ardText, dateTime, day, plural } from '#lib/format.js';
	let { data } = $props();
	const hasIndex = $derived(data.files.some((f) => f.path === 'knowledge/INDEX.md'));
</script>

<svelte:head><title>{data.name} – uk-company cloud knowledge</title></svelte:head>

<header class="page-header" style="margin-top: 0">
	<div>
		<Breadcrumbs items={[{ label: 'Knowledge', href: '/knowledge' }, { label: data.name }]} />
		<h1 class="l" style="margin-top: 12px">{data.name}</h1>
		<div class="chip-row">
			<StatusChip where="cloud" />
			{#if data.number}<Chip tone="outlined">Company number {data.number}</Chip>{/if}
			<span class="small muted">{plural(data.files.length, 'file')} · {formatBytes(data.bytes)} · synced {dateTime(data.updated_at)}</span>
		</div>
	</div>
</header>

{#if data.profile}
	<dl class="summary-list">
		{#if data.profile.incorporation_date}<div><dt>Incorporated</dt><dd>{day(data.profile.incorporation_date)}</dd></div>{/if}
		{#if data.profile.ard}<div><dt>Year end</dt><dd>{ardText(data.profile.ard)}</dd></div>{/if}
		<div><dt>VAT registered</dt><dd>{data.profile.vat_registered ? 'Yes' : 'No'}</dd></div>
		<div><dt>PAYE registered</dt><dd>{data.profile.paye_registered ? 'Yes' : 'No'}</dd></div>
	</dl>
{/if}

<section class="section" aria-labelledby="deadlines-title" style="margin-top: 32px">
	<div class="section-head">
		<h2 id="deadlines-title">Upcoming deadlines</h2>
		{#if data.deadlinesFile}<a href="/knowledge/{data.company}/{data.deadlinesFile.path}">Calendar file</a>{/if}
	</div>
	{#if data.deadlines?.length}
		<div class="card flush"><Deadlines items={data.deadlines} /></div>
		<p class="small muted" style="margin-top: 12px">From the calendar file the plugin made, last synced {dateTime(data.deadlinesFile?.updated_at)}. Ask Claude “what’s due next?” for the latest.</p>
	{:else}
		<EmptyState icon="event" title={data.deadlinesFile ? 'No upcoming deadline in the calendar file' : 'No deadlines here yet'} level={3} compact>
			<p>{data.deadlinesFile ? 'The calendar file has nothing from today on. Make a new one and sync it.' : 'The website shows deadlines from the calendar file the plugin can make. Ask Claude to make one, then sync.'}</p>
			<AskClaude text="export my deadlines to a calendar file and sync to the cloud" />
		</EmptyState>
	{/if}
</section>

{#if data.openActions.length}
	<section class="section" aria-labelledby="actions-title" style="margin-top: 32px">
		<div class="section-head"><h2 id="actions-title">Open actions</h2></div>
		<div class="card flush">
			<ul class="rows">
				{#each data.openActions as a}
					<li class="row" style="min-height: 56px"><span class="row-icon"><Icon name="check_circle" /></span><span class="row-main">{a}</span></li>
				{/each}
			</ul>
		</div>
	</section>
{/if}

{#if data.indexHtml}
	<section class="section" aria-labelledby="index-title" style="margin-top: 32px">
		<div class="section-head"><h2 id="index-title">Knowledge index</h2>{#if hasIndex}<a href="/knowledge/{data.company}/knowledge/INDEX.md">Open INDEX.md</a>{/if}</div>
		<div class="card"><div class="prose compact">{@html data.indexHtml}</div></div>
	</section>
{/if}
