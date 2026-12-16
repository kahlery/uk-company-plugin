<script>
	import { formatBytes } from './plans.js';
	import { groupByFolder } from './viewer.js';
	/** @type {{ files: { path: string, size: number, updated_at: number }[], href: (path: string) => string }} */
	let { files, href } = $props();
	const date = (/** @type {number} */ t) => new Date(t * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
	const groups = $derived(groupByFolder(files));
</script>

{#each groups as [dir, list]}
	<table class="table">
		<caption class="small">{dir ? dir + '/' : 'Company folder'}</caption>
		<thead><tr><th scope="col">File</th><th scope="col" class="num">Size</th><th scope="col">Changed</th></tr></thead>
		<tbody>
			{#each list as f}
				<tr><td><a href={href(f.path)}>{f.path.slice(dir ? dir.length + 1 : 0)}</a></td><td class="num">{formatBytes(f.size)}</td><td>{date(f.updated_at)}</td></tr>
			{/each}
		</tbody>
	</table>
{/each}
