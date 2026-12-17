<script>
	import '#lib/app.css';
	import Icon from '#lib/Icon.svelte';
	import WorkspaceMenu from '#lib/ui/WorkspaceMenu.svelte';
	import { page } from '$app/state';

	let { data, children } = $props();
	/** @param {string} href @param {string[]} [also] */
	const current = (href, also = []) =>
		[href, ...also].some((h) => page.url.pathname === h || (h !== '/' && page.url.pathname.startsWith(h + '/'))) ? 'page' : undefined;
	// The knowledge browser uses the full width for its two panes.
	const wide = $derived(/^\/(knowledge|local|drive)(\/|$)/.test(page.url.pathname));
	const home = $derived(data.user ? '/dashboard' : '/');

	const nav = $derived(
		data.user
			? [
					{ href: '/dashboard', label: 'Home', icon: 'home' },
					{ href: '/knowledge', label: 'Knowledge', icon: 'menu_book' },
					...(!data.workspace?.cloud ? [{ href: '/local', label: 'This computer', short: 'Computer', icon: 'computer', railOnly: true }] : []),
					{ href: '/drive', label: 'Drive', icon: 'hard_drive' },
					{ href: '/workspace', label: 'Workspace', icon: 'groups', also: ['/invite'] },
					{ href: '/account', label: 'Account', icon: 'account_circle', also: ['/pricing', '/billing', '/device'] },
					...(data.user.admin ? [{ href: '/admin', label: 'Admin', icon: 'verified_user', railOnly: true }] : [])
				]
			: [
					{ href: '/', label: 'Home', icon: 'home' },
					{ href: '/pricing', label: 'Plans', icon: 'sell' },
					{ href: '/local', label: 'This computer', short: 'Computer', icon: 'computer' },
					{ href: '/sign-in', label: 'Sign in', icon: 'login', also: ['/create-account'], phoneOnly: true }
				]
	);
</script>

<a href="#main-content" class="skip-link">Skip to main content</a>
<nav class="nav-rail" aria-label="Menu">
	<a href={home} class="rail-logo"><img src="/logo.svg" alt="" width="44" height="44" /><span class="visually-hidden">uk-company home</span></a>
	<ul class="rail-items">
		{#each nav as item (item.href)}
			{@const on = current(item.href, item.also)}
			<li class:phone-only={item.phoneOnly} class:rail-only={item.railOnly}>
				<a href={item.href} class="rail-item" aria-current={on}><span class="rail-indicator"><Icon name={item.icon} filled={!!on} /></span><span class="rail-label">{#if item.short}<span class="label-long">{item.label}</span><span class="label-short" aria-hidden="true">{item.short}</span>{:else}{item.label}{/if}</span></a>
			</li>
		{/each}
	</ul>
	<ul class="rail-items rail-end">
		{#if data.user}
			<li>
				<form method="POST" action="/sign-out"><button class="rail-item"><span class="rail-indicator"><Icon name="logout" /></span><span class="rail-label">Sign out</span></button></form>
			</li>
		{:else}
			<li><a href="/sign-in" class="rail-item" aria-current={current('/sign-in', ['/create-account'])}><span class="rail-indicator"><Icon name="login" filled={!!current('/sign-in', ['/create-account'])} /></span><span class="rail-label">Sign in</span></a></li>
		{/if}
	</ul>
</nav>
<div class="app-body">
	<header class="top-bar" class:wide>
		<a class="brand" href={home}>
			<img class="brand-mark" src="/logo.svg" alt="" width="32" height="32" />
			<span class="brand-name">uk-company <small>cloud knowledge</small></span>
		</a>
		<span class="chip small neutral beta">Beta</span>
		<span class="spacer"></span>
		{#if data.user && data.workspace}
			<WorkspaceMenu current={data.workspace} workspaces={data.workspaces} back={page.url.pathname} />
		{/if}
	</header>
	<main id="main-content" class:wide>
		{@render children()}
	</main>
	<footer class="site-footer" class:wide>
		<div class="footer-inner">
			<nav class="footer-nav" aria-label="Footer">
				<div>
					<h2 class="footer-heading">Product</h2>
					<ul>
						<li><a href="/">About uk-company</a></li>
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
