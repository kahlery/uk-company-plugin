<script>
	// Knowledge read straight from this computer. `ukco local` runs a read-only server on 127.0.0.1 and opens
	// /local#port=<p>&token=<t>. The fragment never reaches our server; the page keeps the two values in sessionStorage
	// (this tab only) and then shows only the company and file in the fragment, e.g. #c=acme-ltd&p=knowledge/INDEX.md.
	import { onMount } from 'svelte';
	import FileTable from '#lib/FileTable.svelte';
	import FileView from '#lib/FileView.svelte';
	import { formatBytes } from '#lib/plans.js';
	import { fileView } from '#lib/viewer.js';

	const KEY = 'ukco-local';
	/** @type {{ port: number, token: string } | null} */
	let conn = $state(null);
	/** @type {'checking' | 'none' | 'refused' | 'token' | 'error' | 'ok'} */
	let status = $state('checking');
	let errorText = $state('');
	/** @type {any[]} */
	let companies = $state([]);
	/** @type {any} */
	let company = $state(null);
	/** @type {any} */
	let file = $state(null);
	let route = $state({ c: '', p: '' });

	const date = (/** @type {number} */ t) => new Date(t * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
	const day = (/** @type {string} */ d) => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
	const link = (/** @type {string} */ c, p = '') => '#' + new URLSearchParams(p ? { c, p } : c ? { c } : {}).toString();
	const view = $derived(file ? fileView(file.path, file.content) : null);
	const index = $derived(company?.files.some((/** @type {any} */ f) => f.path === 'knowledge/INDEX.md') ? 'knowledge/INDEX.md' : null);

	class BridgeError extends Error {
		/** @param {'refused' | 'token' | 'error'} kind @param {string} message */
		constructor(kind, message) {
			super(message);
			this.kind = kind;
		}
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
		if (!r.ok) throw new BridgeError('error', `The bridge answered ${r.status}.`);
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
		try {
			if (!companies.length || !route.c) companies = (await api('/api/companies'))?.companies ?? [];
			company = route.c ? await api(`/api/companies/${encodeURIComponent(route.c)}`) : null;
			file = company && route.p ? await api(`/api/companies/${encodeURIComponent(route.c)}/file?path=${encodeURIComponent(route.p)}`) : null;
			status = 'ok';
		} catch (e) {
			status = e instanceof BridgeError ? e.kind : 'error';
			errorText = e instanceof Error ? e.message : String(e);
		}
	}

	function forget() {
		sessionStorage.removeItem(KEY);
		conn = null;
		companies = [];
		status = 'none';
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
		load();
		const onHash = () => load();
		addEventListener('hashchange', onHash);
		return () => removeEventListener('hashchange', onHash);
	});
</script>

<svelte:head><title>Knowledge on this computer – uk-company</title></svelte:head>

{#if status === 'ok' && company}
	<ol class="breadcrumbs">
		<li><a href={link('')}>This computer</a></li>
		{#if file}<li><a href={link(route.c)}>{route.c}</a></li>{#each file.path.split('/') as p}<li>{p}</li>{/each}{:else}<li>{route.c}</li>{/if}
	</ol>
{/if}

{#if status === 'ok' && file && view}
	<p class="small muted">On this computer, {formatBytes(file.size)}, changed {date(file.updated_at)}. Read-only.</p>
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<div onclick={follow}><FileView {view} /></div>
{:else if status === 'ok' && company}
	<span class="caption">{company.profile.number ? `Company number ${company.profile.number}` : 'Company'} · on this computer</span>
	<h1 class="l">{company.profile.name ?? company.company}</h1>
	<dl class="summary-list">
		{#if company.profile.ard}<div><dt>Year end (ARD)</dt><dd>{company.profile.ard}</dd></div>{/if}
		<div><dt>VAT registered</dt><dd>{company.profile.vat_registered ? 'Yes' : 'No'}</dd></div>
		<div><dt>PAYE registered</dt><dd>{company.profile.paye_registered ? 'Yes' : 'No'}</dd></div>
	</dl>

	<h2 class="m">Upcoming deadlines</h2>
	{#if company.deadlines.length}
		<table class="table">
			<thead><tr><th scope="col">Due</th><th scope="col" class="num">Days</th><th scope="col">What</th><th scope="col">Who</th></tr></thead>
			<tbody>
				{#each company.deadlines as d}
					<tr>
						<td>{day(d.date)}</td>
						<td class="num">{#if d.days_left < 0}<strong class="tag red">Overdue</strong>{:else}{d.days_left}{/if}</td>
						<td>{d.title}</td>
						<td>{d.authority}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{:else}
		<p class="muted">{company.deadlines_problem ?? 'No open deadlines in the next six months.'}</p>
	{/if}

	{#if index}<p><a class="button secondary" href={link(route.c, index)}>Open the knowledge index</a></p>{/if}

	<h2 class="m">Files</h2>
	{#if company.files.length}
		<FileTable files={company.files} href={(p) => link(route.c, p)} />
	{:else}
		<p class="muted">No files yet.</p>
	{/if}
{:else}
	<h1 class="l">Knowledge on this computer</h1>
	{#if status === 'checking'}
		<p class="muted">Looking for the knowledge on this computer…</p>
	{:else if status === 'ok'}
		<p class="lead">Read straight from <code>~/.ukco</code> on this computer by <code>ukco local</code>. Nothing is uploaded.</p>
		{#if route.c}<div class="error-summary" role="alert"><h2>There is a problem</h2><p>There is no company “{route.c}” on this computer.</p></div>{/if}
		{#if companies.length}
			<table class="table">
				<thead><tr><th scope="col">Company</th><th scope="col" class="num">Files</th><th scope="col" class="num">Size</th><th scope="col">Last change</th></tr></thead>
				<tbody>
					{#each companies as c}
						<tr><td><a href={link(c.company)}>{c.name}</a>{#if c.number}<br /><span class="small muted">{c.number}</span>{/if}</td><td class="num">{c.files}</td><td class="num">{formatBytes(c.bytes)}</td><td>{c.updated_at ? date(c.updated_at) : '–'}</td></tr>
					{/each}
				</tbody>
			</table>
		{:else}
			<div class="inset">There is no company on this computer yet. In Claude Code, run <code>/uk-company:setup</code>.</div>
		{/if}
		<p class="small muted">The connection stops when you stop <code>ukco local</code> (Ctrl-C), or after 2 hours without use. <button class="link-button" onclick={forget}>Disconnect this tab</button></p>
	{:else}
		{#if status === 'refused'}
			<div class="error-summary" role="alert"><h2>Cannot reach your computer</h2>
				<p>The connection to <code>ukco local</code> on port {conn?.port} was refused or blocked. It may have stopped (it stops after 2 hours without use, or with Ctrl-C), or your browser blocked the request: allow this site to reach devices on your local network if it asks. Start it again for a new link.</p>
			</div>
		{:else if status === 'token'}
			<div class="error-summary" role="alert"><h2>The link has expired</h2>
				<p><code>ukco local</code> is running but did not accept this page’s key, so it was probably restarted. Open the new link it printed, or start it again.</p>
			</div>
		{:else if status === 'error'}
			<div class="error-summary" role="alert"><h2>There is a problem</h2><p>{errorText}</p></div>
		{/if}
		<p class="lead">On the Free plan your company knowledge stays on your computer in <code>~/.ukco</code>. This page can show it without uploading it.</p>
		<h2 class="m">Open the knowledge on this computer</h2>
		<ol class="list">
			<li>In Claude Code, ask Claude: <strong>“open my company knowledge”</strong>. Or run this in a terminal:
				<pre>python3 "$CLAUDE_PLUGIN_ROOT/scripts/ukco.py" local</pre>
				(<code>ukco local</code> if you set up the <code>ukco</code> alias).
			</li>
			<li>Your browser opens this page with a one-time key in the link. Your browser reads the files from <code>127.0.0.1</code>; they are not sent to uk-company.</li>
			<li>Stop it with Ctrl-C. It also stops by itself after 2 hours without use.</li>
		</ol>
		<p class="small muted">Works in Chrome, Edge and Firefox. Safari blocks secure pages from reading from your computer this way; use another browser, or a cloud plan to read your knowledge anywhere.</p>
		{#if conn}<p class="small"><button class="link-button" onclick={forget}>Forget the old link</button></p>{/if}
	{/if}
{/if}
