<script>
	let { data, form } = $props();
</script>

<svelte:head><title>Connect the plugin – uk-company cloud knowledge</title></svelte:head>

{#if form?.done === 'approved'}
	<div class="panel">
		<h1>Plugin connected</h1>
		<div class="body">You can close this tab and go back to Claude Code</div>
	</div>
	{#if !data.cloud}
		<p>You are on the Free plan, so the plugin keeps your knowledge on your computer. <a href="/pricing">Choose a cloud plan</a> to share it between computers and Claude cloud sessions.</p>
	{/if}
{:else if form?.done === 'denied'}
	<h1 class="l">Sign-in cancelled</h1>
	<p>The plugin was not connected. You can close this tab.</p>
{:else}
	<div class="grid two-thirds">
		<div>
			{#if form?.error || data.invalid}
				<div class="error-summary" role="alert"><h2>There is a problem</h2><a href="#code">{form?.error ?? 'This code is not valid or has expired. Run the sign-in again in Claude Code.'}</a></div>
			{/if}
			<span class="caption">Signed in as {data.email}</span>
			<h1 class="l">Connect the uk-company plugin</h1>
			{#if data.client && !form?.error}
				<p>Check that this code is the one shown in Claude Code, then approve.</p>
				<dl class="summary-list">
					<div><dt>Code</dt><dd><strong>{data.code}</strong></dd></div>
					<div><dt>Device</dt><dd>{data.client}</dd></div>
					<div><dt>Plan</dt><dd>{data.plan}</dd></div>
				</dl>
				<div class="warning-text"><span class="icon" aria-hidden="true">!</span><span>Only approve if you started this sign-in yourself. The plugin will be able to read and change your company knowledge.</span></div>
				<form method="POST">
					<input type="hidden" name="code" value={data.code} />
					<div class="button-group">
						<button class="button" name="decision" value="approve">Approve</button>
						<button class="button secondary" name="decision" value="deny">Cancel</button>
					</div>
				</form>
			{:else}
				<form method="GET">
					<div class="form-group" class:error={form?.error || data.invalid}>
						<label for="code">Enter the code shown in Claude Code</label>
						<div class="hint">For example, BCDF-GHJK</div>
						<input class="input code" id="code" name="code" autocomplete="off" spellcheck="false" value={data.code} />
					</div>
					<button class="button">Continue</button>
				</form>
			{/if}
		</div>
	</div>
{/if}
