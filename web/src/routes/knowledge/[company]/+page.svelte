<script>
	import Icon from '#lib/Icon.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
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

<Breadcrumbs items={[{ label: 'Knowledge', href: '/knowledge' }, { label: data.name }]} />
<PageHeader title={data.name} icon="apartment" area="knowledge" lede="{plural(data.files.length, 'file')} · {formatBytes(data.bytes)} · synced {dateTime(data.updated_at)}">
	{#snippet meta()}
		<StatusChip where="cloud" small />
		{#if data.number}<Chip tone="neutral" small>Company {data.number}</Chip>{/if}
		{#if data.profile}
			{#if data.profile.incorporation_date}<Chip tone="neutral" small icon="event">Incorporated {day(data.profile.incorporation_date)}</Chip>{/if}
			{#if data.profile.ard}<Chip tone="neutral" small icon="calendar_month">Year end {ardText(data.profile.ard)}</Chip>{/if}
			<Chip tone={data.profile.vat_registered ? 'success' : 'neutral'} small icon={data.profile.vat_registered ? 'check' : undefined}>VAT {data.profile.vat_registered ? 'registered' : 'not registered'}</Chip>
			<Chip tone={data.profile.paye_registered ? 'success' : 'neutral'} small icon={data.profile.paye_registered ? 'check' : undefined}>PAYE {data.profile.paye_registered ? 'registered' : 'not registered'}</Chip>
		{/if}
	{/snippet}
</PageHeader>

{#if data.openActions.length}
	<section aria-labelledby="actions-title">
		<div class="section-head"><h2 id="actions-title">Open actions</h2></div>
		<ul class="attention">
			{#each data.openActions as a}
				<li><div class="item action-item"><span class="row-icon action-icon"><Icon name="check_circle" /></span><span class="what">{a}</span></div></li>
			{/each}
		</ul>
	</section>
{/if}

<section class="section" aria-labelledby="deadlines-title" style="margin-top: 32px">
	<div class="section-head">
		<h2 id="deadlines-title">Upcoming deadlines</h2>
		{#if data.deadlinesFile}<a href="/knowledge/{data.company}/{data.deadlinesFile.path}">Calendar file</a>{/if}
	</div>
	{#if data.deadlines?.length}
		<Deadlines items={data.deadlines} />
		<p class="hint" style="margin-top: 12px">From the plugin’s calendar file, synced {dateTime(data.deadlinesFile?.updated_at)}. Ask Claude “what’s due next?” for the latest.</p>
	{:else}
		<EmptyState icon="event" title={data.deadlinesFile ? 'No upcoming deadline in the calendar file' : 'No deadlines here yet'} level={3} compact>
			<p>{data.deadlinesFile ? 'The calendar file has nothing from today on. Make a new one and sync it.' : 'The website shows deadlines from the calendar file the plugin can make. Ask Claude to make one, then sync.'}</p>
			<AskClaude text="export my deadlines to a calendar file and sync to the cloud" />
		</EmptyState>
	{/if}
</section>

{#if data.indexHtml}
	<section class="section" aria-labelledby="index-title" style="margin-top: 32px">
		<details class="index-box">
			<summary><h2 id="index-title">Knowledge index</h2><span class="small muted">Topics and notes from INDEX.md</span><Icon name="expand_more" /></summary>
			<div class="prose compact">{@html data.indexHtml}</div>
			{#if hasIndex}<p class="small"><a href="/knowledge/{data.company}/knowledge/INDEX.md">Open INDEX.md</a></p>{/if}
		</details>
	</section>
{/if}

<style>
	.action-item { grid-template-columns: 40px minmax(0, 1fr) !important; }
	.action-icon { background: var(--md-sys-color-warning-container); color: var(--md-sys-color-on-warning-container); }
	.index-box { border-radius: var(--md-sys-shape-corner-extra-large); background: var(--md-sys-color-surface-container-low); }
	.index-box > summary { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1) var(--space-3); padding: var(--space-4) var(--space-5); list-style: none; cursor: pointer; border-radius: inherit; }
	.index-box > summary::-webkit-details-marker { display: none; }
	.index-box > summary h2 { margin: 0; font: var(--md-sys-typescale-title-large); font-weight: var(--md-sys-typescale-emphasized-weight); }
	.index-box > summary :global(.icon) { margin-left: auto; color: var(--area); transition: transform var(--md-sys-motion-duration-short4) var(--md-sys-motion-easing-standard); }
	.index-box[open] > summary :global(.icon) { transform: rotate(180deg); }
	.index-box > .prose, .index-box > p { padding: 0 var(--space-5); }
	.index-box > :last-child { padding-bottom: var(--space-5); margin-bottom: 0; }
</style>
