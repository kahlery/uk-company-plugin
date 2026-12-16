<script>
	// The companies in a workspace (cloud) or on this computer (/local).
	import Icon from '../Icon.svelte';
	import { dateShort, plural } from '../format.js';
	/** @type {{ companies: { company: string, name?: string, number?: string | null, files: number, updated_at: number }[], href: (c: string) => string, current?: string | null, heading: string, children?: import('svelte').Snippet }} */
	let { companies, href, current = null, heading, children } = $props();
</script>

<div class="kb-side-head"><span class="title">{heading}</span></div>
{@render children?.()}
<ul class="nav-list">
	{#each companies as c (c.company)}
		<li>
			<a class="nav-link" href={href(c.company)} aria-current={current === c.company ? 'page' : undefined}>
				<Icon name="apartment" />
				<span class="text"><span>{c.name ?? c.company}</span><span class="sub">{c.number ? c.number + ' · ' : ''}{plural(c.files, 'file')}{c.updated_at ? ' · ' + dateShort(c.updated_at) : ''}</span></span>
			</a>
		</li>
	{:else}
		<li class="nav-empty">No companies yet.</li>
	{/each}
</ul>
