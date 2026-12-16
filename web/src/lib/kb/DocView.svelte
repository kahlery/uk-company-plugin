<script>
	// One knowledge file: breadcrumbs, title, where it is from, when it changed, download and copy link, then the
	// typeset content.
	import Icon from '../Icon.svelte';
	import Breadcrumbs from '../ui/Breadcrumbs.svelte';
	import StatusChip from '../ui/StatusChip.svelte';
	import CopyButton from '../ui/CopyButton.svelte';
	import FileView from '../FileView.svelte';
	import { dateTime, fileIcon } from '../format.js';
	import { formatBytes } from '../plans.js';
	/** @type {{ crumbs: { label: string, href?: string }[], path: string, view: import('../viewer.js').FileViewData, where: 'local' | 'cloud',
	 *   updated_at: number, size: number, version?: number, downloadHref?: string, link?: string, copyLabel?: string, copiedLabel?: string, backHref: string, backLabel: string,
	 *   onclick?: (e: MouseEvent) => void }} */
	let { crumbs, path, view, where, updated_at, size, version, downloadHref, link, copyLabel = 'Copy link', copiedLabel = 'Link copied', backHref, backLabel, onclick } = $props();
	const name = $derived(path.split('/').pop() ?? path);
</script>

<article aria-labelledby="doc-title">
	<header class="doc-head">
		<a class="button text kb-back" href={backHref}><Icon name="arrow_back" />{backLabel}</a>
		<Breadcrumbs items={crumbs} />
		<h1 class="doc-title" id="doc-title"><Icon name={fileIcon(path)} />{name}</h1>
		<div class="doc-meta">
			<StatusChip {where} small />
			<span class="facts">
				<span>Updated {dateTime(updated_at)}</span>
				<span>{formatBytes(size)}</span>
				{#if version}<span>Version {version}</span>{/if}
				{#if where === 'local'}<span>Read-only</span>{/if}
			</span>
		</div>
		{#if downloadHref || link}
			<div class="doc-actions">
				{#if downloadHref}<a class="button tonal small" href={downloadHref} download><Icon name="download" />Download</a>{/if}
				{#if link}<CopyButton text={link} label={copyLabel} {copiedLabel} variant="outlined" />{/if}
			</div>
		{/if}
	</header>
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<div {onclick}><FileView {view} /></div>
</article>
