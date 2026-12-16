<script>
	let { data, form } = $props();
	const next = $derived(encodeURIComponent(data.next));
</script>

<svelte:head><title>Join a workspace – uk-company cloud knowledge</title></svelte:head>

<div class="grid two-thirds">
	<div>
		{#if form?.error}
			<div class="error-summary" role="alert"><h2>There is a problem</h2><p>{form.error}</p></div>
		{/if}
		<h1 class="l">Join a workspace</h1>
		{#if !data.invite}
			<p>This invite link is not valid. Check that you copied all of it, or ask the person who sent it for a new one.</p>
		{:else if data.invite.problem}
			<p>This invite link from {data.invite.owner_email} was {data.invite.problem === 'used' ? 'already used' : data.invite.problem}. Invite links work once, for 7 days. Ask for a new one.</p>
		{:else if data.invite.already}
			<p>You are already a member of {data.invite.owner_email}’s workspace.</p>
			<a class="button" href="/workspace">Go to your workspaces</a>
		{:else}
			<p><strong>{data.invite.owner_email}</strong> invited you to their uk-company workspace ({data.invite.plan} plan). Members read the workspace’s company knowledge on this site and in Claude Code, and can add to it. The owner pays for the plan and can remove you at any time.</p>
			{#if data.signedIn}
				<p>You are signed in as {data.email}.</p>
				<form method="POST"><button class="button">Join the workspace</button></form>
			{:else}
				<div class="button-group">
					<a class="button" href="/sign-in?next={next}">Sign in to join</a>
					<a class="button secondary" href="/create-account?next={next}">Create an account</a>
				</div>
			{/if}
		{/if}
	</div>
</div>
