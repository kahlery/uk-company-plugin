<script>
	// Upcoming deadlines, coloured by urgency: overdue red, 14 days or less amber, later slate.
	import Chip from '../ui/Chip.svelte';
	import { dayParts, daysLeft, urgency, urgencyTone } from '../format.js';
	/** @type {{ items: { date: string, title: string, authority?: string, days_left: number, company?: string, companyName?: string }[], linkCompany?: boolean }} */
	let { items, linkCompany = false } = $props();
</script>

<ul class="attention">
	{#each items as d (d.date + d.title + (d.company ?? ''))}
		{@const p = dayParts(d.date)}
		<li>
			{#snippet body()}
				<span class="date-badge {urgency(d.days_left)}" aria-hidden="true"><b>{p.d}</b><span>{p.m}</span></span>
				<div>
					<div class="what">{d.title}</div>
					<div class="who"><span class="visually-hidden">Due {p.d} {p.m}. </span>{#if d.companyName}<span>{d.companyName}</span>{/if}{#if d.companyName && d.authority}<span aria-hidden="true">·</span>{/if}{#if d.authority}<span>{d.authority}</span>{/if}</div>
				</div>
				<span class="when-chip">{#if d.days_left < 0}<Chip tone="error" small icon="error">Overdue</Chip>{:else}<Chip tone={urgencyTone(d.days_left)} small icon={d.days_left <= 14 ? 'schedule' : undefined}>{daysLeft(d.days_left)}</Chip>{/if}</span>
			{/snippet}
			{#if linkCompany && d.company}<a href="/knowledge/{d.company}">{@render body()}</a>{:else}<div class="item">{@render body()}</div>{/if}
		</li>
	{/each}
</ul>
