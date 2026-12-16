<script>
	import { page } from '$app/state';
	import Shell from '#lib/kb/Shell.svelte';
	import FileNav from '#lib/kb/FileNav.svelte';
	import { plural } from '#lib/format.js';
	let { data, children } = $props();
	const path = $derived(page.params.path ?? null);
</script>

<Shell docOpen={Boolean(path)} sideLast label="Files of {data.name}">
	{#snippet side()}
		<FileNav
			files={data.files}
			href={(p) => `/knowledge/${data.company}/${p}`}
			current={path}
			title={data.name}
			sub={plural(data.files.length, 'file')}
			overviewHref="/knowledge/{data.company}"
			overviewCurrent={!path}
			backHref="/knowledge"
			backLabel="All companies"
		/>
	{/snippet}
	{@render children()}
</Shell>
