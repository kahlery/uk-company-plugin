<script>
	import Turnstile from '#lib/Turnstile.svelte';
	let { data, form } = $props();
	const errors = $derived(/** @type {Record<string, string>} */ (form?.errors ?? {}));
</script>

<svelte:head><title>{form?.errors ? 'Error: ' : ''}Create an account – uk-company cloud knowledge</title></svelte:head>

<div class="auth">
	<div class="auth-card">
		<img class="auth-logo" src="/logo.svg" alt="" width="56" height="56" />
		<h1>Create an account</h1>
		<p class="sub">Every account starts on the Free plan. You can choose a cloud plan afterwards.</p>
		{#if Object.keys(errors).length}
			<div class="error-summary" role="alert" tabindex="-1">
				<h2>There is a problem</h2>
				<ul class="list">
					{#each Object.entries(errors) as [field, msg]}<li><a href="#{field}">{msg}</a></li>{/each}
				</ul>
			</div>
		{/if}
		<form method="POST" novalidate>
			<input type="hidden" name="next" value={data.next} />
			<div class="form-group" class:error={errors.email}>
				<label for="email">Email address</label>
				{#if errors.email}<span class="error-message" id="email-error"><span class="visually-hidden">Error:</span> {errors.email}</span>{/if}
				<input class="input" id="email" name="email" type="email" autocomplete="email" spellcheck="false" value={form?.email ?? ''} aria-invalid={errors.email ? 'true' : undefined} aria-describedby={errors.email ? 'email-error' : undefined} />
			</div>
			<div class="form-group" class:error={errors.password}>
				<label for="password">Create a password</label>
				<div class="hint" id="password-hint">At least 10 characters</div>
				{#if errors.password}<span class="error-message" id="password-error"><span class="visually-hidden">Error:</span> {errors.password}</span>{/if}
				<input class="input" id="password" name="password" type="password" autocomplete="new-password" aria-invalid={errors.password ? 'true' : undefined} aria-describedby="password-hint{errors.password ? ' password-error' : ''}" />
			</div>
			<Turnstile siteKey={data.turnstileSiteKey} action="signup" error={errors['turnstile-check']} />
			<button class="button full start">Create account</button>
			<p class="auth-note">By creating an account you agree to the <a href="/terms">Terms</a> and <a href="/privacy">Privacy notice</a>.</p>
		</form>
		<p class="auth-foot">Already have an account? <a href="/sign-in?next={encodeURIComponent(data.next)}">Sign in</a></p>
	</div>
</div>
