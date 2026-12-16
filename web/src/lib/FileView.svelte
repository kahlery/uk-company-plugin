<script>
	/** @type {{ view: import('./viewer.js').FileViewData }} */
	let { view } = $props();
</script>

{#if view.kind === 'md'}
	<div class="prose">{@html view.html}</div>
{:else if view.kind === 'csv'}
	<!-- svelte-ignore a11y_no_noninteractive_tabindex (a scrollable region must be reachable by keyboard) -->
	<div class="table-scroll" tabindex="0" role="region" aria-label="Table">
		<table class="table">
			{#if view.rows.length}
				<thead><tr>{#each view.rows[0] as h}<th scope="col">{h}</th>{/each}</tr></thead>
			{/if}
			<tbody>
				{#each view.rows.slice(1) as r}<tr>{#each r as c}<td>{c}</td>{/each}</tr>{/each}
			</tbody>
		</table>
	</div>
{:else}
	<pre class="plain-text">{view.text}</pre>
{/if}
