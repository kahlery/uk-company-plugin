<script>
	import Chip from '../ui/Chip.svelte';
	import { dayParts, daysLeft } from '../format.js';
	/** @type {{ items: { date: string, title: string, authority?: string, days_left: number }[] }} */
	let { items } = $props();
</script>

<ul class="deadlines">
	{#each items as d (d.date + d.title)}
		{@const p = dayParts(d.date)}
		<li class="deadline">
			<span class="date-badge" aria-hidden="true"><b>{p.d}</b><span>{p.m}</span></span>
			<div>
				<div class="what">{d.title}</div>
				<div class="who"><span class="visually-hidden">Due {p.d} {p.m}. </span>{d.authority ?? ''}</div>
			</div>
			{#if d.days_left < 0}<Chip tone="error" small icon="error">Overdue</Chip>{:else}<Chip tone={d.days_left <= 7 ? 'primary' : 'neutral'} small>{daysLeft(d.days_left)}</Chip>{/if}
		</li>
	{/each}
</ul>
