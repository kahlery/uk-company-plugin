<script>
	import Icon from '#lib/Icon.svelte';
	import { PLANS, formatBytes, seatsLabel } from '#lib/plans.js';
	let { data } = $props();

	const INSTALL_URL = 'https://github.com/kahlery/uk-company-plugin#installation';

	// One card per plugin skill. Keep each line to what the skill in skills/<name>/SKILL.md actually does.
	const features = [
		{ icon: 'calendar_month', title: 'Deadlines and calendar', skill: 'deadlines', text: 'Works out Companies House, Corporation Tax, VAT, PAYE and Self Assessment dates from your company’s dates. Adds them to Apple, Google or Outlook Calendar, and can email you 30, 14, 7, 3 and 1 day before each one.' },
		{ icon: 'receipt_long', title: 'Bookkeeping', skill: 'bookkeeping', text: 'Imports bank statement CSVs, sorts transactions into categories with VAT, tracks the director’s loan account and shows profit and loss.' },
		{ icon: 'description', title: 'Annual accounts', skill: 'accounts', text: 'Prepares micro-entity (FRS 105) or small company (FRS 102 Section 1A) accounts from your ledger, with the year-end adjustments.' },
		{ icon: 'account_balance', title: 'Corporation Tax', skill: 'corporation-tax', text: 'Works out the tax at 19% or 25% with marginal relief, and builds the computation for the CT600: capital allowances, losses and s455.' },
		{ icon: 'percent', title: 'VAT', skill: 'vat', text: 'Watches the registration threshold, helps you choose a scheme and prepares the 9-box return from your ledger for Making Tax Digital software.' },
		{ icon: 'groups', title: 'Payroll', skill: 'payroll', text: 'PAYE registration, director salary, RTI submissions (FPS and EPS), Employment Allowance, workplace pensions, P60 and P11D.' },
		{ icon: 'savings', title: 'Dividends', skill: 'dividends', text: 'Checks the company has enough distributable reserves, then writes the board minutes and a dividend voucher for each shareholder.' },
		{ icon: 'payments', title: 'Salary, dividends and director tax', skill: 'director-tax', text: 'Finds the best split between salary and dividends from official rates, and works out dividend tax and Self Assessment figures.' },
		{ icon: 'apartment', title: 'Companies House', skill: 'companies-house', text: 'Confirmation statement, identity verification, changes of directors, address or people with significant control, and statutory registers.' },
		{ icon: 'mail', title: 'Mail-watch', skill: 'mail-watch', text: 'Reads letters from HMRC and Companies House in your Gmail, read-only, every hour. Keeps the facts and open actions, and flags suspected phishing.' },
		{ icon: 'update', title: 'Weekly update', skill: 'weekly-update', text: 'Checks GOV.UK, HMRC and Companies House every week. Updates rates and rules from official sources only, and emails you what changed for your company.' },
		{ icon: 'support_agent', title: 'Advisor', skill: 'advisor', text: 'Answers general questions about running a UK limited company, runs a compliance health check and points you to the right step.' }
	];
</script>

<svelte:head>
	<title>uk-company: a virtual accountant for UK limited companies in Claude Code</title>
	<meta name="description" content="A Claude Code plugin that tracks your UK limited company’s deadlines, does the tax maths from official rates and prepares bookkeeping, accounts and returns. Optional cloud knowledge for every Claude session." />
</svelte:head>

<section class="hero" aria-labelledby="hero-title">
	<div class="hero-text">
		<p class="eyebrow reveal">Claude Code plugin for UK limited companies</p>
		<h1 id="hero-title" class="reveal d1">A virtual accountant for your limited company, inside Claude Code</h1>
		<p class="lead reveal d2">
			The uk-company plugin tracks every filing and payment deadline, does the tax maths from official rates and prepares
			your bookkeeping, accounts and returns. You stay in charge of what gets filed.
		</p>
		<div class="button-group reveal d3">
			{#if data.user}
				<a class="button start" href="/dashboard">Go to your dashboard <Icon name="arrow_forward" /></a>
			{:else}
				<a class="button start" href="/create-account">Get started <Icon name="arrow_forward" /></a>
			{/if}
			<a class="button outlined start" href={INSTALL_URL}><Icon name="download" /> Install the plugin</a>
		</div>
		{#if !data.user}
			<p class="small muted">Free to use on your own computer. Already have an account? <a href="/sign-in">Sign in</a>.</p>
		{/if}
	</div>

	<figure class="hero-visual reveal d2">
		<div class="term" role="img" aria-label="Example conversation in Claude Code. The director asks what is due next for Example Ltd. Claude lists one overdue PAYE payment and the next four deadlines, then offers to add them to the calendar.">
			<div class="term-bar" aria-hidden="true"><span></span><span></span><span></span><b>claude · Example Ltd</b></div>
			<div class="term-body" aria-hidden="true">
				<p class="term-user"><span class="term-prompt">&gt;</span> what’s due next?</p>
				<p class="term-tool">● uk-company:deadlines</p>
				<p>Example Ltd (12345678) has one overdue item and four coming up:</p>
				<ul class="term-list">
					<li class="overdue"><span class="d">22 Nov</span><span class="t">Pay PAYE/NIC to HMRC</span><span class="s">Overdue</span></li>
					<li class="urgent"><span class="d">22 Dec</span><span class="t">Pay PAYE/NIC to HMRC</span><span class="s">6 days</span></li>
					<li><span class="d">31 Dec</span><span class="t">File annual accounts at Companies House</span><span class="s">15 days</span></li>
					<li><span class="d">1 Jan</span><span class="t">Pay Corporation Tax</span><span class="s">16 days</span></li>
					<li><span class="d">31 Jan</span><span class="t">Directors: Self Assessment 2025-26</span><span class="s">46 days</span></li>
				</ul>
				<p>The November PAYE payment is overdue, so pay it first. Shall I prepare the accounts next, or add these dates to your calendar?</p>
			</div>
		</div>
		<figcaption class="small muted">An example conversation. Example Ltd is a made-up company.</figcaption>
	</figure>
</section>

<section class="lp-section" aria-labelledby="features-title">
	<h2 id="features-title">What it does</h2>
	<p class="section-intro">Each part is a skill in the plugin. Ask Claude in plain English, or run the slash command.</p>
	<ul class="feature-grid">
		{#each features as f}
			<li class="feature">
				<span class="feature-icon"><Icon name={f.icon} /></span>
				<h3>{f.title}</h3>
				<p>{f.text}</p>
				<code>/uk-company:{f.skill}</code>
			</li>
		{/each}
	</ul>
</section>

<section class="lp-section" aria-labelledby="how-title">
	<h2 id="how-title">How it works</h2>
	<ol class="steps">
		<li>
			<h3>Install the plugin</h3>
			<p>In Claude Code, add the marketplace and install <code>uk-company</code>. It needs Python 3.9 or later and nothing else. <a href={INSTALL_URL}>Installation steps</a>.</p>
		</li>
		<li>
			<h3>Run setup and sign in</h3>
			<p>Run <code>/uk-company:setup</code> and give your company number. Setup builds the company profile and its deadlines. It opens this website so you can sign in, or you can skip that and stay local.</p>
		</li>
		<li>
			<h3>It keeps track for you</h3>
			<p>Each time Claude Code starts, it shows what is overdue or due in the next 30 days. Optional jobs send reminder emails, keep rates and rules up to date and read official letters.</p>
		</li>
		<li>
			<h3>Share knowledge across sessions</h3>
			<p>On a cloud plan, your company knowledge syncs between your computers and Claude cloud sessions, and you can read it on this website.</p>
		</li>
	</ol>
</section>

<section class="lp-section" aria-labelledby="cloud-title">
	<h2 id="cloud-title">Cloud knowledge</h2>
	<p class="section-intro">
		The plugin remembers your company profile, deadlines, bookkeeping and the facts it finds in official letters. On Free,
		that stays on your computer. A cloud plan keeps it here, so every session you sign in works from the same knowledge.
	</p>
	<ul class="plan-strip">
		{#each PLANS as plan}
			<li class="plan-mini" class:featured={plan.id === 'starter'}>
				<h3>{plan.name}</h3>
				<p class="price">{plan.price} {#if plan.period}<span>{plan.period}</span>{/if}</p>
				<p class="small">{plan.summary}</p>
				<p class="small" style="display: flex; align-items: center; gap: 8px"><Icon name="groups" size={20} /><strong>{seatsLabel(plan)}</strong>{#if plan.cloud}<span>· {plan.companies === 1 ? '1 company' : `up to ${plan.companies} companies`}</span>{/if}</p>
				<p class="small" style="display: flex; align-items: center; gap: 8px"><Icon name="hard_drive" size={20} />{#if plan.driveBytes}<strong>{formatBytes(plan.driveBytes)}</strong><span>UK Company Drive</span>{:else}<span>No Drive: knowledge stays on your computer</span>{/if}</p>
			</li>
		{/each}
	</ul>
	<a class="button tonal" href="/pricing">Compare plans <Icon name="arrow_forward" /></a>
</section>

<section class="lp-section" aria-labelledby="faq-title">
	<h2 id="faq-title">Questions</h2>
	<div class="faq">
		<details>
			<summary>Is this tax advice?</summary>
			<p>
				No. The plugin and this service are not tax advice or professional advice, and they are not from HMRC or Companies
				House. Responsibility for the figures stays with the company’s directors. For investigations, R&amp;D claims, share
				schemes, group structures or selling the business, use a qualified accountant.
			</p>
		</details>
		<details>
			<summary>Does it file anything for me?</summary>
			<p>
				No. It prepares the figures, documents and filing steps, but it never submits, files or pays anything. You file
				accounts and the confirmation statement on Companies House’s online service, and Self Assessment on HMRC’s. The CT600
				and VAT returns must go through HMRC-recognised software, because HMRC’s free CT600 service closed in March 2026 and
				VAT returns must use Making Tax Digital software. Low-cost and free options exist.
			</p>
		</details>
		<details>
			<summary>Where is my data kept?</summary>
			<p>
				On Free, or if you never sign in, everything stays on your computer in <code>~/.ukco</code>, one folder per company,
				and nothing is uploaded. On Starter or Pro, the plugin also keeps a copy of those folders on our server so you can use
				them from other computers and Claude cloud sessions. Email bodies, passwords, one-time codes, card numbers and full
				bank account numbers are never stored. See the <a href="/privacy">Privacy notice</a>.
			</p>
		</details>
		<details>
			<summary>What do I need?</summary>
			<ul class="list">
				<li>Claude Code.</li>
				<li>Python 3.9 or later (the plugin uses only the standard library).</li>
				<li>For the weekly update emails and mail-watch: Gmail (or Outlook) connected in your claude.ai connector settings.</li>
				<li>Optional: a free Companies House API key, so setup can pull your company’s dates automatically.</li>
			</ul>
		</details>
		<details>
			<summary>Can I cancel a cloud plan?</summary>
			<p>
				Yes, at any time on the Account page. Your cloud knowledge stays readable and you can pull it back to your computer.
				See the <a href="/terms#cancelling">Terms</a> for cancelling, refunds and your 14-day right to cancel.
			</p>
		</details>
	</div>
</section>

<section class="cta-band" aria-labelledby="cta-title">
	<h2 id="cta-title">Keep on top of your company’s deadlines</h2>
	<p>Install the plugin, run setup, and see what is due next.</p>
	<div class="button-group">
		{#if data.user}
			<a class="button start" href="/dashboard">Go to your dashboard <Icon name="arrow_forward" /></a>
		{:else}
			<a class="button start" href="/create-account">Get started <Icon name="arrow_forward" /></a>
		{/if}
		<a class="button outlined start" href={INSTALL_URL}><Icon name="download" /> Install the plugin</a>
	</div>
</section>
