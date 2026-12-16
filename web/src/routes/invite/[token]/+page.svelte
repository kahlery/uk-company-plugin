<script>
	import Icon from '#lib/Icon.svelte';
	let { data, form } = $props();
	const next = $derived(encodeURIComponent(data.next));
</script>

<svelte:head><title>Join a workspace – uk-company cloud knowledge</title></svelte:head>

<div class="auth">
	<div class="auth-card">
		<span class="empty-icon" style="margin: 0 auto 16px"><Icon name={data.invite && !data.invite.problem ? 'group_add' : 'link'} /></span>
		<h1>Join a workspace</h1>
		{#if form?.error}
			<div class="error-summary" role="alert"><h2>There is a problem</h2><p>{form.error}</p></div>
		{/if}
		{#if !data.invite}
			<p class="sub">This invite link is not valid. Check that you copied all of it, or ask the person who sent it for a new one.</p>
		{:else if data.invite.problem}
			<p class="sub">This invite link from {data.invite.owner_email} was {data.invite.problem === 'used' ? 'already used' : data.invite.problem}. Invite links work once, for 7 days. Ask for a new one.</p>
		{:else if data.invite.already}
			<p class="sub">You are already a member of {data.invite.name}.</p>
			<a class="button full" href="/workspace">Go to your workspaces</a>
		{:else}
			<p class="sub"><strong>{data.invite.owner_email}</strong> invited you to <strong>{data.invite.name}</strong> ({data.invite.plan} plan).</p>
			<ul class="can-list">
				<li class="yes"><Icon name="check" /><span>Read the workspace’s company knowledge on this site and in Claude Code.</span></li>
				<li class="yes"><Icon name="check" /><span>Add companies and files to it.</span></li>
				<li class="no"><Icon name="info" /><span>The owner pays for the plan and can remove you at any time.</span></li>
			</ul>
			{#if data.signedIn}
				<p class="small muted" style="text-align: center">You are signed in as {data.email}.</p>
				<form method="POST"><button class="button full start"><Icon name="group_add" />Join the workspace</button></form>
			{:else}
				<div class="button-group" style="flex-direction: column; align-items: stretch; margin: 0">
					<a class="button start" href="/sign-in?next={next}">Sign in to join</a>
					<a class="button tonal start" href="/create-account?next={next}">Create an account</a>
				</div>
			{/if}
		{/if}
	</div>
</div>
