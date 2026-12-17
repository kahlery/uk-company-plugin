<script>
	import Icon from '#lib/Icon.svelte';
	import { PLANS, formatBytes, seatsLabel } from '#lib/plans.js';
	let { data } = $props();

	const INSTALL_URL = 'https://github.com/kahlery/uk-company-plugin#installation';

	// The plugin's skills in three groups. Keep each line to what the skill in skills/<name>/SKILL.md actually does.
	const groups = [
		{
			id: 'deadlines', area: 'knowledge', icon: 'event', title: 'Stay on top of deadlines', intro: 'Every date worked out, reminded and kept up to date.',
			items: [
				{ icon: 'calendar_month', title: 'Deadlines and calendar', skill: 'deadlines', text: 'Companies House, Corporation Tax, VAT, PAYE and Self Assessment dates, in your calendar, with email reminders.' },
				{ icon: 'apartment', title: 'Companies House', skill: 'companies-house', text: 'Confirmation statement, identity verification, officer and address changes, statutory registers.' },
				{ icon: 'mail', title: 'Mail-watch', skill: 'mail-watch', text: 'Reads HMRC and Companies House letters in Gmail, read-only, and flags suspected phishing.' },
				{ icon: 'update', title: 'Weekly update', skill: 'weekly-update', text: 'Checks GOV.UK every week and emails you what changed for your company.' }
			]
		},
		{
			id: 'books', area: 'drive', icon: 'receipt_long', title: 'Books, accounts and tax', intro: 'From bank statement to the figures for your returns.',
			items: [
				{ icon: 'receipt_long', title: 'Bookkeeping', skill: 'bookkeeping', text: 'Imports bank CSVs, categorises with VAT, tracks the director’s loan, shows profit and loss.' },
				{ icon: 'description', title: 'Annual accounts', skill: 'accounts', text: 'Micro-entity (FRS 105) or small company (FRS 102 1A) accounts from your ledger.' },
				{ icon: 'account_balance', title: 'Corporation Tax', skill: 'corporation-tax', text: 'The tax with marginal relief, and the CT600 computation: allowances, losses, s455.' },
				{ icon: 'percent', title: 'VAT', skill: 'vat', text: 'Threshold watch, scheme choice and the 9-box return for Making Tax Digital software.' }
			]
		},
		{
			id: 'pay', area: 'workspace', icon: 'payments', title: 'Pay yourself and your team', intro: 'Salary, dividends and payroll, with the rules checked.',
			items: [
				{ icon: 'groups', title: 'Payroll', skill: 'payroll', text: 'PAYE, director salary, RTI (FPS and EPS), Employment Allowance, pensions, P60 and P11D.' },
				{ icon: 'savings', title: 'Dividends', skill: 'dividends', text: 'Checks distributable reserves, then writes the board minutes and vouchers.' },
				{ icon: 'payments', title: 'Salary, dividends and director tax', skill: 'director-tax', text: 'The best salary and dividend split, dividend tax and Self Assessment figures.' },
				{ icon: 'support_agent', title: 'Advisor', skill: 'advisor', text: 'General questions, a compliance health check, and the right next step.' }
			]
		}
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
		<p class="lead reveal d2">Every filing and payment deadline tracked, the tax maths done from official rates, and your books, accounts and returns prepared. You stay in charge of what gets filed.</p>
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
	<p class="section-intro">Twelve skills. Ask Claude in plain English, or run the slash command.</p>
	<div class="skill-groups">
		{#each groups as g (g.id)}
			<section class="skill-group" data-area={g.area} aria-labelledby="group-{g.id}">
				<div class="skill-group-head">
					<span class="band-icon" aria-hidden="true"><Icon name={g.icon} filled /></span>
					<div><h3 id="group-{g.id}">{g.title}</h3><p>{g.intro}</p></div>
				</div>
				<ul class="skills">
					{#each g.items as f (f.skill)}
						<li>
							<span class="row-icon"><Icon name={f.icon} /></span>
							<div>
								<h4>{f.title}</h4>
								<p>{f.text}</p>
								<code>/uk-company:{f.skill}</code>
							</div>
						</li>
					{/each}
				</ul>
			</section>
		{/each}
	</div>
</section>

<section class="lp-section" aria-labelledby="how-title">
	<h2 id="how-title">How it works</h2>
	<ol class="how">
		<li><h3>Install</h3><p>Add the marketplace in Claude Code and install <code>uk-company</code>. <a href={INSTALL_URL}>Steps</a></p></li>
		<li><h3>Run setup</h3><p><code>/uk-company:setup</code> with your company number builds the profile and deadlines.</p></li>
		<li><h3>It keeps track</h3><p>Each session starts with what is overdue or due in the next 30 days.</p></li>
		<li><h3>Share it</h3><p>On a cloud plan, every computer and Claude session uses the same knowledge.</p></li>
	</ol>
</section>

<section class="lp-section" aria-labelledby="cloud-title">
	<h2 id="cloud-title">Cloud knowledge</h2>
	<p class="section-intro">Free keeps everything on your computer. A cloud plan keeps it here, for every session and person you sign in.</p>
	<ul class="plan-strip">
		{#each PLANS as plan}
			<li class="plan-mini" class:featured={plan.id === 'pro'}>
				<h3>{plan.name}</h3>
				<p class="price">{plan.price} {#if plan.period}<span>{plan.period}</span>{/if}</p>
				<p class="small mini-fact"><Icon name="groups" size={20} /><strong>{seatsLabel(plan)}</strong>{#if plan.cloud}<span>· {plan.companies === 1 ? '1 company' : `up to ${plan.companies} companies`}</span>{/if}</p>
				<p class="small mini-fact"><Icon name="hard_drive" size={20} />{#if plan.driveBytes}<strong>{formatBytes(plan.driveBytes)}</strong><span>UK Company Drive</span>{:else}<span>On your computer only</span>{/if}</p>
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
