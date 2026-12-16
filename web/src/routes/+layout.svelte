<script>
	import '#lib/app.css';
	import { page } from '$app/state';

	let { data, children } = $props();
	const current = (/** @type {string} */ href) => (page.url.pathname === href || (href !== '/' && page.url.pathname.startsWith(href + '/')) ? 'page' : undefined);
</script>

<a href="#main-content" class="skip-link">Skip to main content</a>
<header class="site-header">
	<div class="width-container">
		<a href="/" class="brand"><img src="/logo.svg" alt="" />uk-company <small>cloud knowledge</small></a>
		<nav aria-label="Menu">
			<ul class="site-nav">
				<li><a href="/pricing" aria-current={current('/pricing')}>Plans</a></li>
				{#if data.user}
					<li><a href="/knowledge" aria-current={current('/knowledge')}>Knowledge</a></li>
					<li><a href="/account" aria-current={current('/account')}>Account</a></li>
					<li>
						<form method="POST" action="/sign-out"><button>Sign out</button></form>
					</li>
				{:else}
					<li><a href="/sign-in" aria-current={current('/sign-in')}>Sign in</a></li>
				{/if}
			</ul>
		</nav>
	</div>
</header>
<div class="width-container">
	<div class="phase-banner"><strong class="tag">Beta</strong>This is a new service. It is not a government service.</div>
	<main id="main-content">
		{@render children()}
	</main>
</div>
<footer class="site-footer">
	<div class="width-container">
		<ul>
			<li><a href="/pricing">Plans</a></li>
			<li><a href="/terms">Terms</a></li>
			<li><a href="/privacy">Privacy</a></li>
			<li><a href="mailto:berkay.aslan@vafaill.co.uk">Contact</a></li>
			<li><a href="https://github.com/kahlery/uk-company-plugin">Plugin source</a></li>
		</ul>
		<p>Run by VAFAILL LTD. uk-company is an independent tool and is not part of, or endorsed by, GOV.UK, HMRC or Companies House.</p>
		<p class="small">VAFAILL LTD is a company registered in England and Wales, company number 15031213. Registered office: Office 403, Screenworks, 22 Highbury Grove, London N5 2ER, United Kingdom.</p>
	</div>
</footer>
