<script>
	// Knowledge read straight from this computer. `ukco local` runs a read-only server on 127.0.0.1 and opens
	// /local#port=<p>&token=<t>. The fragment never reaches our server; the page keeps the two values in sessionStorage
	// (this tab only) and then shows only the company and file in the fragment, e.g. #c=acme-ltd&p=knowledge/INDEX.md.
	import { onMount } from 'svelte';
	import Icon from '#lib/Icon.svelte';
	import Shell from '#lib/kb/Shell.svelte';
	import CompanyNav from '#lib/kb/CompanyNav.svelte';
	import FileNav from '#lib/kb/FileNav.svelte';
	import DocView from '#lib/kb/DocView.svelte';
	import Deadlines from '#lib/kb/Deadlines.svelte';
	import AskClaude from '#lib/ui/AskClaude.svelte';
	import Breadcrumbs from '#lib/ui/Breadcrumbs.svelte';
	import Chip from '#lib/ui/Chip.svelte';
	import Command from '#lib/ui/Command.svelte';
	import CopyButton from '#lib/ui/CopyButton.svelte';
	import EmptyState from '#lib/ui/EmptyState.svelte';
	import StatusChip from '#lib/ui/StatusChip.svelte';
	import { formatBytes } from '#lib/plans.js';
	import { ardText, dateTime, day, plural } from '#lib/format.js';
	import { fileView } from '#lib/viewer.js';

	const KEY = 'ukco-local';
	const START = 'python3 "$CLAUDE_PLUGIN_ROOT/scripts/ukco.py" local';
	/** @type {{ port: number, token: string } | null} */
	let conn = $state(null);
	/** @type {'checking' | 'none' | 'permission' | 'blocked' | 'refused' | 'safari' | 'token' | 'error' | 'ok'} */
	let status = $state('checking');
	let errorText = $state('');
	let safari = $state(false);
	/** @type {any[]} */
	let companies = $state([]);
	/** @type {any} */
	let company = $state(null);
	/** @type {any} */
	let file = $state(null);
	let route = $state({ c: '', p: '' });

	const link = (/** @type {string} */ c, p = '') => '#' + new URLSearchParams(p ? { c, p } : c ? { c } : {}).toString();
	const view = $derived(file ? fileView(file.path, file.content) : null);
	const index = $derived(company?.files.some((/** @type {any} */ f) => f.path === 'knowledge/INDEX.md') ? 'knowledge/INDEX.md' : null);
	const companyName = $derived(company?.profile?.name ?? route.c);
	const reopenLink = $derived(conn ? `${location.origin}/local#port=${conn.port}&token=${conn.token}` : '');

	class BridgeError extends Error {
		/** @param {'refused' | 'token' | 'error'} kind @param {string} message */
		constructor(kind, message) {
			super(message);
			this.kind = kind;
		}
	}

	/** Chrome asks before a website reads from this computer (Local Network Access). null: not known. */
	async function lnaState() {
		for (const name of ['local-network-access', 'loopback-network']) {
			try {
				return (await navigator.permissions.query(/** @type {any} */ ({ name }))).state;
			} catch {
				/* not supported under this name */
			}
		}
		return null;
	}

	/** @param {string} path */
	async function api(path) {
		if (!conn) throw new BridgeError('refused', 'not connected');
		let r;
		try {
			r = await fetch(`http://127.0.0.1:${conn.port}${path}`, { headers: { Authorization: `Bearer ${conn.token}` }, cache: 'no-store' });
		} catch {
			throw new BridgeError('refused', 'no connection');
		}
		if (r.status === 401) throw new BridgeError('token', 'token rejected');
		if (r.status === 404) return null;
		if (!r.ok) throw new BridgeError('error', `The local reader answered ${r.status}.`);
		return r.json();
	}

	function readHash() {
		const h = new URLSearchParams(location.hash.slice(1));
		const port = Number(h.get('port'));
		const token = h.get('token') ?? '';
		if (port > 0 && port < 65536 && /^[\w-]{20,128}$/.test(token)) {
			sessionStorage.setItem(KEY, JSON.stringify({ port, token }));
			conn = { port, token };
			// Keep the token out of the address bar, history and bookmarks.
			const c = h.get('c') ?? '', p = h.get('p') ?? '';
			history.replaceState(null, '', location.pathname + (c ? link(c, p) : ''));
			return { c, p };
		}
		return { c: h.get('c') ?? '', p: h.get('p') ?? '' };
	}

	async function load() {
		route = readHash();
		if (!conn) {
			try {
				const s = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
				conn = s && Number.isInteger(s.port) && typeof s.token === 'string' ? s : null;
			} catch {
				conn = null;
			}
		}
		if (!conn) {
			status = 'none';
			return;
		}
		if (status !== 'ok') {
			const lna = await lnaState();
			if (lna === 'denied') {
				status = 'blocked';
				return;
			}
			if (lna === 'prompt') status = 'permission';
		}
		try {
			if (!companies.length || !route.c) companies = (await api('/api/companies'))?.companies ?? [];
			company = route.c ? await api(`/api/companies/${encodeURIComponent(route.c)}`) : null;
			file = company && route.p ? await api(`/api/companies/${encodeURIComponent(route.c)}/file?path=${encodeURIComponent(route.p)}`) : null;
			status = 'ok';
			if (file) scrollTo({ top: 0 });
		} catch (e) {
			const kind = e instanceof BridgeError ? e.kind : 'error';
			if (kind === 'refused') status = safari ? 'safari' : (await lnaState()) === 'denied' ? 'blocked' : 'refused';
			else status = kind;
			errorText = e instanceof Error ? e.message : String(e);
		}
	}

	function forget() {
		sessionStorage.removeItem(KEY);
		conn = null;
		companies = [];
		company = null;
		file = null;
		status = 'none';
		history.replaceState(null, '', location.pathname);
	}

	/** Relative links inside a Markdown file (e.g. INDEX.md → hmrc-vat.md) open the other local file. @param {MouseEvent} e */
	function follow(e) {
		const a = /** @type {HTMLElement} */ (e.target).closest?.('a');
		const href = a?.getAttribute('href') ?? '';
		if (!a || !file || /^([a-z]+:|#|\/)/i.test(href)) return;
		e.preventDefault();
		const parts = file.path.split('/').slice(0, -1);
		for (const seg of href.split('#')[0].split('/')) {
			if (seg === '..') parts.pop();
			else if (seg && seg !== '.') parts.push(seg);
		}
		location.hash = link(route.c, parts.join('/')).slice(1);
	}

	onMount(() => {
		safari = /^((?!chrome|chromium|crios|fxios|edg|android).)*safari/i.test(navigator.userAgent);
		load();
		const onHash = () => load();
		addEventListener('hashchange', onHash);
		return () => removeEventListener('hashchange', onHash);
	});
</script>

<svelte:head><title>{status === 'ok' && company ? `${file ? file.path + ' – ' : ''}${companyName} – ` : ''}Knowledge on this computer – uk-company</title></svelte:head>

{#snippet startSteps()}
	<ol class="steps-list">
		<li>
			<div>
				<h3>Start the local reader</h3>
				<p>In Claude Code, ask Claude:</p>
				<AskClaude text="open my company knowledge" />
				<span class="or">Or run this in a terminal (<code>ukco local</code> if you set up the alias):</span>
				<Command text={START} />
			</div>
		</li>
		<li>
			<div>
				<h3>Open the link it gives you</h3>
				<p>Your browser opens this page with a one-time key. If Chrome asks whether this site may reach devices on your network, choose <strong>Allow</strong>. The files are read from <code>127.0.0.1</code> and are not sent to uk-company.</p>
			</div>
		</li>
		<li>
			<div>
				<h3>Stop it when you are done</h3>
				<p>Press Ctrl-C in the terminal. It also stops by itself after 2 hours without use.</p>
			</div>
		</li>
	</ol>
{/snippet}

{#snippet guide(icon, title, problem, body)}
	<section class="guide" class:problem aria-labelledby="guide-title" role={problem ? 'alert' : undefined}>
		<span class="guide-icon"><Icon name={icon} /></span>
		<div>
			<StatusChip where="local" small />
			<h2 id="guide-title">{title}</h2>
			{@render body()}
		</div>
	</section>
{/snippet}

{#if status === 'ok' && company && file && view}
	<Shell docOpen label="Files of {companyName}">
		{#snippet side()}
			<FileNav files={company.files} href={(p) => link(route.c, p)} current={route.p} title={companyName} sub={plural(company.files.length, 'file')} overviewHref={link(route.c)} backHref={link('')} backLabel="All companies on this computer" />
		{/snippet}
		<DocView
			crumbs={[{ label: 'This computer', href: link('') }, { label: companyName, href: link(route.c) }, ...file.path.split('/').map((/** @type {string} */ p) => ({ label: p }))]}
			path={file.path}
			{view}
			where="local"
			updated_at={file.updated_at}
			size={file.size}
			link={`~/.ukco/companies/${route.c}/${file.path}`}
			copyLabel="Copy file path"
			copiedLabel="Path copied"
			backHref={link(route.c)}
			backLabel={companyName}
			onclick={follow}
		/>
	</Shell>
{:else if status === 'ok' && company}
	<Shell sideLast label="Files of {companyName}">
		{#snippet side()}
			<FileNav files={company.files} href={(p) => link(route.c, p)} title={companyName} sub={plural(company.files.length, 'file')} overviewHref={link(route.c)} overviewCurrent backHref={link('')} backLabel="All companies on this computer" />
		{/snippet}
		<header class="page-header" style="margin-top: 0">
			<div>
				<Breadcrumbs items={[{ label: 'This computer', href: link('') }, { label: companyName }]} />
				<h1 class="l" style="margin-top: 12px">{companyName}</h1>
				<div class="chip-row">
					<StatusChip where="local" />
					{#if company.profile.number}<Chip tone="outlined">Company number {company.profile.number}</Chip>{/if}
					<span class="small muted">{plural(company.files.length, 'file')} · read-only</span>
				</div>
			</div>
			{#if index}<div class="actions"><a class="button tonal" href={link(route.c, index)}><Icon name="article" />Open the knowledge index</a></div>{/if}
		</header>
		<dl class="summary-list">
			{#if company.profile.incorporation_date}<div><dt>Incorporated</dt><dd>{day(company.profile.incorporation_date)}</dd></div>{/if}
			{#if company.profile.ard}<div><dt>Year end</dt><dd>{ardText(company.profile.ard)}</dd></div>{/if}
			<div><dt>VAT registered</dt><dd>{company.profile.vat_registered ? 'Yes' : 'No'}</dd></div>
			<div><dt>PAYE registered</dt><dd>{company.profile.paye_registered ? 'Yes' : 'No'}</dd></div>
		</dl>
		<section class="section" aria-labelledby="deadlines-title" style="margin-top: 32px">
			<div class="section-head"><h2 id="deadlines-title">Upcoming deadlines</h2><span class="small muted">Worked out on this computer today</span></div>
			{#if company.deadlines.length}
				<div class="card flush"><Deadlines items={company.deadlines} /></div>
			{:else}
				<EmptyState icon="event" title="No deadlines to show" level={3} compact>
					<p>{company.deadlines_problem ? `The ${company.deadlines_problem}.` : 'No open deadlines in the next six months.'}</p>
				</EmptyState>
			{/if}
		</section>
	</Shell>
{:else if status === 'ok'}
	<Shell label="Companies on this computer">
		{#snippet side()}
			<CompanyNav {companies} href={(c) => link(c)} heading="On this computer" />
		{/snippet}
		<header class="page-header" style="margin-top: 0">
			<div>
				<span class="eyebrow">Read straight from <code>~/.ukco</code> by <code>ukco local</code></span>
				<h1 class="l">Knowledge on this computer</h1>
				<div class="chip-row"><StatusChip where="local" /><Chip tone="success" small icon="check">Connected</Chip><span class="small muted">Nothing is uploaded</span></div>
			</div>
		</header>
		{#if route.c}<div class="error-summary" role="alert"><h2>There is a problem</h2><p>There is no company “{route.c}” on this computer.</p></div>{/if}
		{#if companies.length}
			<div class="card-grid two">
				{#each companies as c (c.company)}
					<a class="card company-card" href={link(c.company)}>
						<div class="head">
							<span class="row-icon"><Icon name="apartment" /></span>
							<div style="min-width: 0"><div class="name">{c.name}</div><div class="num">{c.number ? `Company number ${c.number}` : c.company}</div></div>
						</div>
						<div class="foot"><span>{plural(c.files, 'file')} · {formatBytes(c.bytes)}</span>{#if c.updated_at}<span>Changed {dateTime(c.updated_at)}</span>{/if}</div>
					</a>
				{/each}
			</div>
		{:else}
			<EmptyState icon="apartment" title="No company on this computer yet">
				<p>Set one up in Claude Code with <code>/uk-company:setup</code>. It asks for your company number and builds the profile.</p>
			</EmptyState>
		{/if}
		<p class="small muted" style="margin-top: 24px">The connection stops when you stop <code>ukco local</code> (Ctrl-C), or after 2 hours without use. <button class="link-button" onclick={forget}>Disconnect this tab</button></p>
	</Shell>
{:else}
	<header class="page-header">
		<div>
			<span class="eyebrow">This computer</span>
			<h1 class="l">Knowledge on this computer</h1>
			<p class="lead">On the Free plan your company knowledge stays on your computer in <code>~/.ukco</code>. This page can show it without uploading it.</p>
		</div>
	</header>
	{#if status === 'checking'}
		<div class="guide" aria-busy="true"><span class="guide-icon"><Icon name="sync" /></span><div><h2>Looking for the knowledge on this computer…</h2><p class="muted">This takes a moment.</p></div></div>
		<noscript><p>This page needs JavaScript to read the files on your computer.</p></noscript>
	{:else if status === 'permission'}
		{#snippet b()}
			<p>Chrome is asking whether this site may reach devices on your local network. Choose <strong>Allow</strong> in the prompt near the address bar. The page then reads the files from <code>127.0.0.1</code>, on this computer only.</p>
			<div class="button-group"><button class="button" onclick={load}><Icon name="refresh" />Try again</button></div>
		{/snippet}
		{@render guide('lock', 'Allow access in Chrome', false, b)}
	{:else if status === 'blocked'}
		{#snippet b()}
			<p>Chrome is set to stop this site from reaching devices on your local network, so it cannot read your files.</p>
			<ol class="list">
				<li>Click the site settings icon to the left of the address bar.</li>
				<li>Set <strong>Local network access</strong> to <strong>Allow</strong>.</li>
				<li>Reload the page.</li>
			</ol>
			<div class="button-group"><button class="button" onclick={() => location.reload()}><Icon name="refresh" />Reload</button><button class="button text" onclick={forget}>Forget this link</button></div>
		{/snippet}
		{@render guide('lock', 'Chrome blocked access to this computer', true, b)}
	{:else if status === 'safari'}
		{#snippet b()}
			<p>Safari stops secure websites from reading from your computer this way. Open this page in Chrome, Edge or Firefox, or choose a cloud plan to read your knowledge anywhere.</p>
			{#if reopenLink}
				<p>Copy the link for this session and paste it into the other browser:</p>
				<div class="button-group"><CopyButton text={reopenLink} label="Copy the link" copiedLabel="Link copied" variant="tonal" /><a class="button text" href="/pricing">Compare plans</a></div>
			{/if}
		{/snippet}
		{@render guide('computer', 'Safari cannot read from this computer', true, b)}
	{:else if status === 'token'}
		{#snippet b()}
			<p><code>ukco local</code> is running but did not accept this page’s key, so it was probably restarted. Open the newest link it printed, or ask Claude again.</p>
			<AskClaude text="open my company knowledge" />
			<div class="button-group"><button class="button text" onclick={forget}>Forget the old link</button></div>
		{/snippet}
		{@render guide('key', 'This link has expired', true, b)}
	{:else if status === 'refused'}
		{#snippet b()}
			<p>Nothing answered on port {conn?.port}. <code>ukco local</code> may have stopped: it stops after 2 hours without use, or with Ctrl-C. Start it again for a new link.</p>
			{@render startSteps()}
			<div class="button-group" style="margin-top: 24px"><button class="button tonal" onclick={load}><Icon name="refresh" />Try again</button><button class="button text" onclick={forget}>Forget the old link</button></div>
		{/snippet}
		{@render guide('sync', 'The local reader is not running', true, b)}
	{:else if status === 'error'}
		{#snippet b()}
			<p>{errorText}</p>
			<div class="button-group"><button class="button tonal" onclick={load}><Icon name="refresh" />Try again</button></div>
		{/snippet}
		{@render guide('error', 'Something went wrong', true, b)}
	{:else}
		{#snippet b()}
			<p>Start the local reader and this page shows your companies, deadlines and files, read-only.</p>
			{@render startSteps()}
			{#if safari}
				<div class="notification warn" role="note" style="margin: 24px 0 0"><p>Safari stops secure websites from reading from your computer. Use Chrome, Edge or Firefox for this page.</p></div>
			{/if}
		{/snippet}
		{@render guide('computer', 'Open the knowledge on this computer', false, b)}
		<p class="small muted" style="margin-top: 24px">Works in Chrome, Edge and Firefox. On a cloud plan you can read your knowledge from anywhere: <a href="/pricing">compare plans</a>.</p>
	{/if}
{/if}
