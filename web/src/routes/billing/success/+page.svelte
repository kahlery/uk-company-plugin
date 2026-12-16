<script>
	import Icon from '#lib/Icon.svelte';
	import AskClaude from '#lib/ui/AskClaude.svelte';
	import Command from '#lib/ui/Command.svelte';
	let { data } = $props();
</script>

<svelte:head><title>Subscription confirmed – uk-company cloud knowledge</title></svelte:head>

<div class="auth">
	<div class="auth-card wide">
		<span class="empty-icon" style="margin: 0 auto 16px; background: var(--md-sys-color-success-container); color: var(--md-sys-color-on-success-container)"><Icon name="check_circle" /></span>
		<h1>Subscription confirmed</h1>
		<p class="sub">You are on the <strong>{data.plan}</strong> plan.</p>
		<h2 class="card-title">What happens next</h2>
		<p>If the plugin is already connected, upload your company knowledge. In Claude Code, ask Claude:</p>
		<AskClaude text="sync my company knowledge to the cloud" />
		<p class="small muted">Or run:</p>
		<Command text={'python3 "$CLAUDE_PLUGIN_ROOT/scripts/ukco.py" cloud push'} />
		<p class="small muted">If it is not connected yet, run <code>/uk-company:setup</code> in Claude Code.</p>
		<div class="button-group" style="margin: 24px 0 0; justify-content: center">
			<a class="button" href="/dashboard">Go to your dashboard</a>
			<a class="button outlined" href="/workspace">Invite people</a>
		</div>
	</div>
</div>
