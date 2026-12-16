<script>
	let { data } = $props();
</script>

<svelte:head><title>Subscription confirmed – uk-company cloud knowledge</title></svelte:head>

<div class="panel">
	<h1>Subscription confirmed</h1>
	<div class="body">You are on the <strong>{data.plan}</strong> plan</div>
</div>
<h2 class="m">What happens next</h2>
<p>If the plugin is already connected, upload your company knowledge with:</p>
<pre>python3 "$CLAUDE_PLUGIN_ROOT/scripts/ukco.py" cloud push</pre>
<p>or ask Claude to “sync my company knowledge to the cloud”. If it is not connected yet, run <code>/uk-company:setup</code> in Claude Code.</p>
<p><a href="/account">Go to your account</a></p>
