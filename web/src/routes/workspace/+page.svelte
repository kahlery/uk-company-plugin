<script>
	import { page } from '$app/state';
	let { data, form } = $props();
	const owner = $derived(data.ws.role === 'owner');
	const date = (/** @type {number} */ t) => new Date(t * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
	/** @type {number | null} */
	let copied = $state(null);
	/** @param {string} link @param {number} id */
	async function copy(link, id) {
		try {
			await navigator.clipboard.writeText(link);
			copied = id;
		} catch {
			copied = null;
		}
	}
</script>

<svelte:head><title>Workspace – uk-company cloud knowledge</title></svelte:head>

{#if form?.error}
	<div class="error-summary" role="alert"><h2>There is a problem</h2><p>{form.error}</p></div>
{/if}
{#if form?.invited}
	<div class="notification success" role="alert"><div class="title">Success</div><div class="content"><p>Invite link created. Copy it below and send it to the person yourself. It works once and expires after 7 days.</p></div></div>
{:else if form?.removed}
	<div class="notification success" role="alert"><div class="title">Success</div><div class="content"><p>The member was removed. They can no longer read this workspace’s knowledge.</p></div></div>
{:else if form?.revoked}
	<div class="notification success" role="alert"><div class="title">Success</div><div class="content"><p>The invite link no longer works.</p></div></div>
{:else if form && 'deleted' in form}
	<div class="notification success" role="alert"><div class="title">Success</div><div class="content"><p>{form.deleted} cloud {form.deleted === 1 ? 'file was' : 'files were'} deleted. Copies on your computers are unchanged.</p></div></div>
{:else if page.url.searchParams.get('left')}
	<div class="notification success" role="alert"><div class="title">Success</div><div class="content"><p>You left the workspace. You are back in your own workspace.</p></div></div>
{/if}

<span class="caption">{data.ws.personal ? 'Owned by you' : `Owned by ${data.ws.owner_email}`}</span>
<h1 class="l">{data.ws.name}</h1>
<p class="lead">The people in a workspace share its cloud knowledge: the plugin of every member reads and pushes the same companies. The plan belongs to the owner.</p>

{#if data.seats.over}
	<div class="warning-text"><span class="icon" aria-hidden="true">!</span>
		<span>This workspace has {data.seats.used} people but the {data.plan.name} plan allows {data.seats.limit}. Everyone keeps access, but nobody new can be invited until {owner ? 'you choose a bigger plan or remove someone' : 'the owner chooses a bigger plan or removes someone'}.</span>
	</div>
{/if}

<dl class="summary-list">
	<div><dt>Your role</dt><dd>{owner ? 'Owner: billing, invites, members and deleting cloud data' : 'Member: read and push knowledge'}</dd><dd class="actions"></dd></div>
	<div><dt>Plan</dt><dd>{data.plan.name}: {data.seatsText.toLowerCase()}</dd><dd class="actions">{#if owner}<a href="/pricing">Change<span class="visually-hidden"> plan</span></a>{/if}</dd></div>
	<div><dt>People</dt><dd>{data.seats.used} of {data.seats.limit}{data.seats.pending ? `, ${data.seats.pending} invite${data.seats.pending === 1 ? '' : 's'} pending` : ''}</dd><dd class="actions"></dd></div>
	<div><dt>Cloud files</dt><dd>{data.files}</dd><dd class="actions"><a href="/knowledge">Open<span class="visually-hidden"> knowledge</span></a></dd></div>
</dl>

<h2 class="m">Members</h2>
<table class="table">
	<thead><tr><th scope="col">Email</th><th scope="col">Role</th><th scope="col">Joined</th><th scope="col"><span class="visually-hidden">Action</span></th></tr></thead>
	<tbody>
		{#each data.members as m}
			<tr>
				<td>{m.email}{#if m.you} <strong class="tag grey">You</strong>{/if}</td>
				<td>{m.role === 'owner' ? 'Owner' : 'Member'}</td>
				<td>{date(m.joined_at)}</td>
				<td class="num">
					{#if owner && m.role !== 'owner'}
						<form method="POST" action="?/remove"><input type="hidden" name="id" value={m.id} /><button class="link-button">Remove<span class="visually-hidden"> {m.email}</span></button></form>
					{:else if !owner && m.you}
						<form method="POST" action="?/leave"><button class="link-button">Leave workspace</button></form>
					{/if}
				</td>
			</tr>
		{/each}
	</tbody>
</table>

{#if owner}
	<h2 class="m">Invite people</h2>
	{#if data.seats.canInvite}
		<p>Create a link and send it to the person yourself. It works once, for 7 days; they sign in or create an account and join.</p>
		<form method="POST" action="?/invite">
			<div class="form-group">
				<label for="note">Note (optional)</label>
				<div class="hint">Only for you, for example the person’s name or email address.</div>
				<input class="input" id="note" name="note" maxlength="120" autocomplete="off" />
			</div>
			<button class="button">Create invite link</button>
		</form>
	{:else if data.seats.limit <= 1}
		<div class="inset">The Free plan is for one person. <a href="/pricing">Choose Starter (3 people) or Pro (10 people)</a> to invite others.</div>
	{:else}
		<div class="inset">Every place on the {data.plan.name} plan is taken (pending invites count too). Revoke an invite, remove someone or <a href="/pricing">choose a bigger plan</a>.</div>
	{/if}

	{#if data.invites.length}
		<h3 class="s">Pending invites</h3>
		<table class="table">
			<thead><tr><th scope="col">Link</th><th scope="col">Note</th><th scope="col">Expires</th><th scope="col"><span class="visually-hidden">Actions</span></th></tr></thead>
			<tbody>
				{#each data.invites as i}
					<tr>
						<td><label class="visually-hidden" for="inv-{i.id}">Invite link</label><input class="input code" id="inv-{i.id}" readonly value={i.link} onfocus={(e) => e.currentTarget.select()} /></td>
						<td>{i.label || '–'}</td>
						<td>{date(i.expires_at)}</td>
						<td class="num">
							<button type="button" class="link-button" onclick={() => copy(i.link, i.id)}>{copied === i.id ? 'Copied' : 'Copy link'}</button>
							<form method="POST" action="?/revoke"><input type="hidden" name="id" value={i.id} /><button class="link-button">Revoke</button></form>
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}

	<h2 class="m">Delete the cloud knowledge</h2>
	<p>Deletes every file this workspace keeps in the cloud, for every member. The copies on your computers stay.</p>
	<form method="POST" action="?/deleteData">
		<div class="form-group">
			<label><input type="checkbox" name="confirm" value="yes" /> Yes, delete all {data.files} cloud {data.files === 1 ? 'file' : 'files'} of this workspace</label>
		</div>
		<button class="button warning" disabled={!data.files}>Delete cloud knowledge</button>
	</form>
{/if}

<h2 class="m">Your workspaces</h2>
<p>You can belong to several workspaces. The website and, after <code>ukco cloud use &lt;id&gt;</code>, the plugin work in the one you choose.</p>
<table class="table">
	<thead><tr><th scope="col">Workspace</th><th scope="col">Role</th><th scope="col">Plan</th><th scope="col" class="num">ID</th><th scope="col"><span class="visually-hidden">Action</span></th></tr></thead>
	<tbody>
		{#each data.all as w}
			<tr>
				<td>{w.name}{#if w.current} <strong class="tag green">Current</strong>{/if}</td>
				<td>{w.role === 'owner' ? 'Owner' : 'Member'}</td>
				<td>{w.plan}</td>
				<td class="num">{w.id}</td>
				<td class="num">{#if !w.current}<form method="POST" action="?/switch"><input type="hidden" name="id" value={w.id} /><input type="hidden" name="back" value="/workspace" /><button class="link-button">Switch<span class="visually-hidden"> to {w.name}</span></button></form>{/if}</td>
			</tr>
		{/each}
	</tbody>
</table>
