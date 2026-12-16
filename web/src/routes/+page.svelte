<script>
	import Icon from '#lib/Icon.svelte';
	let { data } = $props();
</script>

<svelte:head><title>uk-company cloud knowledge</title></svelte:head>

<div class="grid two-thirds">
	<div>
		<h1>Keep your company’s knowledge in one place for every Claude session</h1>
		<p class="lead">
			The uk-company plugin for Claude Code remembers your company profile, deadlines, bookkeeping and the facts it finds in
			official letters. With a cloud plan, that knowledge is shared by every computer and Claude cloud session you sign in.
		</p>
		{#if data.user}
			<a class="button start" href="/knowledge">Browse your knowledge <Icon name="arrow_forward" /></a>
		{:else}
			<a class="button start" href="/create-account">Start now <Icon name="arrow_forward" /></a>
			<p class="small">Already have an account? <a href="/sign-in">Sign in</a>.</p>
		{/if}
	</div>
</div>

<hr class="section-break" />

<h2 class="m">How it works</h2>
<ol class="list">
	<li>Install the plugin and run <code>/uk-company:setup</code> in Claude Code.</li>
	<li>Setup opens this website in your browser so you can sign in and approve the plugin. Nothing is pasted into the chat.</li>
	<li>On Free, knowledge stays on your computer in <code>~/.ukco</code>. On Starter or Pro, the plugin syncs it here with <code>ukco cloud push</code> and <code>ukco cloud pull</code>.</li>
	<li>Sign in here at any time to read your company knowledge: the profile, the open actions from mail-watch and what each weekly update means for you.</li>
</ol>

<h2 class="m">Plans</h2>
<p>Free keeps everything on your computer. Starter (£5 a month) stores one company in the cloud, Pro (£15 a month) up to 10. <a href="/pricing">Compare plans</a>.</p>

<div class="inset">
	This service stores what your own Claude writes for your company. It does not file anything with HMRC or Companies House
	for you, and it is not tax advice.
</div>
