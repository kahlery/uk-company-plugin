<script>
	/** @type {{ items: { label: string, href?: string }[] }} */
	let { items } = $props();
</script>

<nav class="breadcrumbs" aria-label="Breadcrumb">
	<ol>
		{#each items as item, i}
			<li>{#if item.href && i < items.length - 1}<a href={item.href}>{item.label}</a>{:else if i < items.length - 1}<span class="crumb">{item.label}</span>{:else}<span aria-current="page">{item.label}</span>{/if}</li>
		{/each}
	</ol>
</nav>
