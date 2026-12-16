<script>
	import Turnstile from '#lib/Turnstile.svelte';
	let { data, form } = $props();
	const fieldError = $derived(form?.error && !form?.field);
</script>

<svelte:head><title>{form?.error ? 'Error: ' : ''}Sign in – uk-company cloud knowledge</title></svelte:head>

<div class="auth">
	<div class="auth-card">
		<img class="auth-logo" src="/logo.svg" alt="" width="56" height="56" />
		<h1>Sign in</h1>
		<p class="sub">{data.next.startsWith('/device') ? 'Sign in to connect the uk-company plugin to your account.' : data.next.startsWith('/invite') ? 'Sign in to join the workspace.' : 'Welcome back to uk-company.'}</p>
		{#if form?.error}
			<div class="error-summary" role="alert" tabindex="-1">
				<h2>There is a problem</h2>
				<a href="#{form.field ?? 'email'}">{form.error}</a>
			</div>
		{/if}
		<form method="POST" novalidate>
			<input type="hidden" name="next" value={data.next} />
			<div class="form-group" class:error={fieldError}>
				<label for="email">Email address</label>
				<input class="input" id="email" name="email" type="email" autocomplete="email" spellcheck="false" value={form?.email ?? ''} aria-invalid={fieldError ? 'true' : undefined} />
			</div>
			<div class="form-group" class:error={fieldError}>
				<label for="password">Password</label>
				<input class="input" id="password" name="password" type="password" autocomplete="current-password" aria-invalid={fieldError ? 'true' : undefined} />
			</div>
			<Turnstile siteKey={data.turnstileSiteKey} action="login" error={form?.field === 'turnstile-check' ? form.error : undefined} />
			<button class="button full start">Sign in</button>
		</form>
		<p class="auth-foot">No account yet? <a href="/create-account?next={encodeURIComponent(data.next)}">Create an account</a></p>
	</div>
</div>
