<script>
	import { page } from '$app/state';
	import DocView from '#lib/kb/DocView.svelte';
	let { data } = $props();
	const crumbs = $derived([
		{ label: 'Knowledge', href: '/knowledge' },
		{ label: data.name, href: `/knowledge/${data.company}` },
		...data.path.split('/').map((p) => ({ label: p }))
	]);
</script>

<svelte:head><title>{data.path} – {data.name} – uk-company cloud knowledge</title></svelte:head>

<DocView
	{crumbs}
	path={data.path}
	view={data.view}
	where="cloud"
	updated_at={data.file_updated_at}
	size={data.size}
	version={data.version}
	downloadHref="/download/{data.company}/{data.path}"
	link={page.url.origin + page.url.pathname}
	backHref="/knowledge/{data.company}"
	backLabel={data.name}
/>
