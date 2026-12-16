<script>
	import Icon from '#lib/Icon.svelte';
	let { data, form } = $props();
	const parts = $derived(data.code ? data.code.split('-') : []);
</script>

<svelte:head><title>{form?.error || data.invalid ? 'Error: ' : ''}Connect the plugin – uk-company cloud knowledge</title></svelte:head>

<div class="auth">
	{#if form?.done === 'approved'}
		<div class="auth-card" style="text-align: center">
			<span class="empty-icon" style="margin: 0 auto 16px; background: var(--md-sys-color-success-container); color: var(--md-sys-color-on-success-container)"><Icon name="check_circle" /></span>
			<h1>Plugin connected</h1>
			<p class="sub">You can close this tab and go back to Claude Code.</p>
			{#if !data.cloud}
				<p class="small muted">You are on the Free plan, so the plugin keeps your knowledge on your computer. <a href="/pricing">Choose a cloud plan</a> to share it between computers and Claude cloud sessions.</p>
			{/if}
			<a class="button tonal" href="/dashboard">Go to your dashboard</a>
		</div>
	{:else if form?.done === 'denied'}
		<div class="auth-card" style="text-align: center">
			<span class="empty-icon" style="margin: 0 auto 16px"><Icon name="close" /></span>
			<h1>Sign-in cancelled</h1>
			<p class="sub">The plugin was not connected. You can close this tab.</p>
		</div>
	{:else}
		<div class="auth-card wide">
			<img class="auth-logo" src="/logo.svg" alt="" width="56" height="56" />
			<h1>Connect the plugin</h1>
			<p class="sub">Signed in as <strong>{data.email}</strong></p>
			{#if form?.error || data.invalid}
				<div class="error-summary" role="alert" tabindex="-1"><h2>There is a problem</h2><a href="#code">{form?.error ?? 'This code is not valid or has expired. Run the sign-in again in Claude Code.'}</a></div>
			{/if}
			{#if data.client && !form?.error}
				<p style="text-align: center">Check that this code matches the one in Claude Code.</p>
				<p class="code-display" aria-label="Code {data.code.split('').join(' ')}">
					{#each parts as p, i}{#if i}<span class="dash" aria-hidden="true">–</span>{/if}<span aria-hidden="true">{p}</span>{/each}
				</p>
				<dl class="summary-list">
					<div><dt>Device</dt><dd>{data.client}</dd></div>
					<div><dt>Account plan</dt><dd>{data.plan}</dd></div>
				</dl>
				<h2 class="card-title" style="margin-top: 24px">If you approve, the plugin can</h2>
				<ul class="can-list">
					<li class="yes"><Icon name="check" /><span>Read and update the company knowledge in the workspaces you belong to{data.cloud ? '' : ' (on a cloud plan)'}.</span></li>
					<li class="yes"><Icon name="check" /><span>See your email address, plan and workspaces.</span></li>
					<li class="no"><Icon name="close" /><span>It cannot see your password, change your plan or billing, or invite and remove people.</span></li>
				</ul>
				<div class="warning-text"><span class="icon" aria-hidden="true">!</span><span>Only approve if you started this sign-in yourself. You can remove it at any time on your Account page.</span></div>
				<form method="POST">
					<input type="hidden" name="code" value={data.code} />
					<div class="button-group" style="justify-content: flex-end; margin: 0">
						<button class="button text" name="decision" value="deny">Cancel</button>
						<button class="button start" name="decision" value="approve"><Icon name="check" />Approve</button>
					</div>
				</form>
			{:else}
				<form method="GET">
					<div class="form-group" class:error={form?.error || data.invalid}>
						<label for="code">Enter the code shown in Claude Code</label>
						<div class="hint">For example, BCDF-GHJK</div>
						<input class="input code" id="code" name="code" autocomplete="off" spellcheck="false" value={data.code} style="max-width: none; font-size: 22px" />
					</div>
					<button class="button full start">Continue</button>
				</form>
			{/if}
		</div>
	{/if}
</div>
