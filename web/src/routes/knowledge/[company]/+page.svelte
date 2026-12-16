<script>
	import FileTable from '#lib/FileTable.svelte';
	let { data } = $props();
</script>

<svelte:head><title>{data.profile?.name ?? data.company} – uk-company cloud knowledge</title></svelte:head>

<ol class="breadcrumbs"><li><a href="/knowledge">Knowledge</a></li><li>{data.company}</li></ol>
<span class="caption">{data.profile?.number ? `Company number ${data.profile.number}` : 'Company'}</span>
<h1 class="l">{data.profile?.name ?? data.company}</h1>

{#if data.profile}
	<dl class="summary-list">
		{#if data.profile.ard}<div><dt>Year end (ARD)</dt><dd>{data.profile.ard}</dd></div>{/if}
		<div><dt>VAT registered</dt><dd>{data.profile.vat_registered ? 'Yes' : 'No'}</dd></div>
		<div><dt>PAYE registered</dt><dd>{data.profile.paye_registered ? 'Yes' : 'No'}</dd></div>
	</dl>
{/if}

{#if data.indexHtml}
	<h2 class="m">Knowledge index</h2>
	<div class="doc inset">{@html data.indexHtml}</div>
	<p class="small"><a href="/knowledge/{data.company}/knowledge/INDEX.md">Open the index</a> to follow its links.</p>
{/if}

<h2 class="m">Files</h2>
<FileTable files={data.files} href={(p) => `/knowledge/${data.company}/${p}`} />
