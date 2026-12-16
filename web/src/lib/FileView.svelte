<script>
	/** @type {{ view: import('./viewer.js').FileViewData }} */
	let { view } = $props();
</script>

{#if view.kind === 'md'}
	<div class="doc">{@html view.html}</div>
{:else if view.kind === 'csv'}
	<div style="overflow-x: auto">
		<table class="table small">
			{#if view.rows.length}
				<thead><tr>{#each view.rows[0] as h}<th scope="col">{h}</th>{/each}</tr></thead>
			{/if}
			<tbody>
				{#each view.rows.slice(1) as r}<tr>{#each r as c}<td>{c}</td>{/each}</tr>{/each}
			</tbody>
		</table>
	</div>
{:else}
	<pre>{view.text}</pre>
{/if}
