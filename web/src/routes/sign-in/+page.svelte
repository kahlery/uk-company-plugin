<script>
	import Turnstile from '#lib/Turnstile.svelte';
	let { data, form } = $props();
</script>

<svelte:head><title>{form?.error ? 'Error: ' : ''}Sign in – uk-company cloud knowledge</title></svelte:head>

<div class="grid two-thirds">
	<div>
		{#if form?.error}
			<div class="error-summary" role="alert" tabindex="-1">
				<h2>There is a problem</h2>
				<a href="#{form.field ?? 'email'}">{form.error}</a>
			</div>
		{/if}
		<h1 class="l">Sign in</h1>
		{#if data.next.startsWith('/device')}
			<p>Sign in to connect the uk-company plugin to your account.</p>
		{/if}
		<form method="POST" novalidate>
			<input type="hidden" name="next" value={data.next} />
			<div class="form-group" class:error={form?.error && !form?.field}>
				<label for="email">Email address</label>
				<input class="input" id="email" name="email" type="email" autocomplete="email" spellcheck="false" value={form?.email ?? ''} />
			</div>
			<div class="form-group" class:error={form?.error && !form?.field}>
				<label for="password">Password</label>
				<input class="input" id="password" name="password" type="password" autocomplete="current-password" />
			</div>
			<Turnstile siteKey={data.turnstileSiteKey} action="login" error={form?.field === 'turnstile-check' ? form.error : undefined} />
			<button class="button">Sign in</button>
		</form>
		<p>No account yet? <a href="/create-account?next={encodeURIComponent(data.next)}">Create an account</a>.</p>
	</div>
</div>
