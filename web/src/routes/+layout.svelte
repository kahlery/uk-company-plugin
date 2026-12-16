<script>
	import '#lib/app.css';
	import Icon from '#lib/Icon.svelte';
	import { page } from '$app/state';

	let { data, children } = $props();
	const current = (/** @type {string} */ href) => (page.url.pathname === href || (href !== '/' && page.url.pathname.startsWith(href + '/')) ? 'page' : undefined);
</script>

<a href="#main-content" class="skip-link">Skip to main content</a>
<nav class="nav-rail" aria-label="Menu">
	<a href="/" class="rail-logo"><img src="/logo.svg" alt="" width="40" height="40" /><span class="visually-hidden">uk-company home</span></a>
	<ul class="rail-items">
		<li><a href="/" class="rail-item" aria-current={current('/')}><span class="rail-indicator"><Icon name="home" filled={!!current('/')} /></span><span class="rail-label">Home</span></a></li>
		<li><a href="/pricing" class="rail-item" aria-current={current('/pricing')}><span class="rail-indicator"><Icon name="sell" filled={!!current('/pricing')} /></span><span class="rail-label">Plans</span></a></li>
		{#if data.user}
			<li><a href="/knowledge" class="rail-item" aria-current={current('/knowledge')}><span class="rail-indicator"><Icon name="menu_book" filled={!!current('/knowledge')} /></span><span class="rail-label">Knowledge</span></a></li>
			<li><a href="/workspace" class="rail-item" aria-current={current('/workspace')}><span class="rail-indicator"><Icon name="groups" filled={!!current('/workspace')} /></span><span class="rail-label">Workspace</span></a></li>
			<li><a href="/account" class="rail-item" aria-current={current('/account')}><span class="rail-indicator"><Icon name="account_circle" filled={!!current('/account')} /></span><span class="rail-label">Account</span></a></li>
		{/if}
		{#if !data.workspace?.cloud}
			<li><a href="/local" class="rail-item" aria-current={current('/local')} title="Open the knowledge on this computer"><span class="rail-indicator"><Icon name="computer" filled={!!current('/local')} /></span><span class="rail-label">This computer</span></a></li>
		{/if}
	</ul>
	<ul class="rail-items rail-end">
		{#if data.user}
			<li>
				<form method="POST" action="/sign-out"><button class="rail-item"><span class="rail-indicator"><Icon name="logout" /></span><span class="rail-label">Sign out</span></button></form>
			</li>
		{:else}
			<li><a href="/sign-in" class="rail-item" aria-current={current('/sign-in')}><span class="rail-indicator"><Icon name="login" /></span><span class="rail-label">Sign in</span></a></li>
		{/if}
	</ul>
</nav>
<div class="app-body">
	<header class="top-bar">
		<img class="brand-mark" src="/logo.svg" alt="" width="32" height="32" />
		<span class="brand-name">uk-company <small>cloud knowledge</small> <strong class="tag">Beta</strong></span>
		{#if data.workspace && data.workspaces.length > 1}
			<form method="POST" action="/workspace?/switch" class="search-row" style="margin-left: auto; max-width: 440px">
				<label for="ws-switch" class="visually-hidden">Workspace</label>
				<select class="input" id="ws-switch" name="id" onchange={(e) => e.currentTarget.form?.requestSubmit()}>
					{#each data.workspaces as w}<option value={w.id} selected={w.id === data.workspace.id}>{w.name}</option>{/each}
				</select>
				<input type="hidden" name="back" value={page.url.pathname} />
				<button class="button secondary">Switch</button>
			</form>
		{/if}
	</header>
	<main id="main-content">
		{@render children()}
	</main>
	<footer class="site-footer">
		<div class="footer-inner">
			<nav class="footer-nav" aria-label="Footer">
				<div>
					<h2 class="footer-heading">Product</h2>
					<ul>
						<li><a href="/pricing">Plans</a></li>
						<li><a href="https://github.com/kahlery/uk-company-plugin#installation">Install the plugin</a></li>
						<li><a href="https://github.com/kahlery/uk-company-plugin">Plugin source</a></li>
					</ul>
				</div>
				<div>
					<h2 class="footer-heading">Legal</h2>
					<ul>
						<li><a href="/terms">Terms</a></li>
						<li><a href="/privacy">Privacy</a></li>
					</ul>
				</div>
				<div>
					<h2 class="footer-heading">Company</h2>
					<ul>
						<li><a href="mailto:berkay.aslan@vafaill.co.uk">Contact</a></li>
						<li><a href="https://vafaill.co.uk">VAFAILL LTD</a></li>
					</ul>
				</div>
			</nav>
			<hr class="footer-rule" />
			<div class="footer-meta">
				<img src="/logo.svg" alt="" width="32" height="32" />
				<p>Run by VAFAILL LTD. uk-company is an independent tool and is not part of, or endorsed by, GOV.UK, HMRC or Companies House.</p>
				<p class="small">VAFAILL LTD is a company registered in England and Wales, company number 15031213. Registered office: Office 403, Screenworks, 22 Highbury Grove, London N5 2ER, United Kingdom.</p>
				<p class="small">© {new Date().getFullYear()} VAFAILL LTD</p>
			</div>
		</div>
	</footer>
</div>
