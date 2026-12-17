<script>
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { untrack } from 'svelte';
	import Icon from '#lib/Icon.svelte';
	import Avatar from '#lib/ui/Avatar.svelte';
	import Card from '#lib/ui/Card.svelte';
	import Chip from '#lib/ui/Chip.svelte';
	import CopyButton from '#lib/ui/CopyButton.svelte';
	import Dialog from '#lib/ui/Dialog.svelte';
	import Meter from '#lib/ui/Meter.svelte';
	import Snackbar from '#lib/ui/Snackbar.svelte';
	import { confirmFirst } from '#lib/ui/confirm.js';
	import { dateLong, dateShort, plural } from '#lib/format.js';
	let { data, form } = $props();

	const owner = $derived(data.ws.role === 'owner');
	// The owner and admins invite and remove people and manage the mail list.
	const manager = $derived(owner || data.ws.role === 'admin');
	const roleName = (/** @type {string} */ r) => (r === 'owner' ? 'Owner' : r === 'admin' ? 'Admin' : 'Member');
	const onList = $derived(data.members.filter((m) => m.mail).length);

	// ----- dialogs: invite, rename, confirm
	// Server-rendered state first (no JavaScript: ?invite=1, ?rename=1 or a just-created link), then kept in step.
	let inviteOpen = $state(untrack(() => data.open === 'invite' || Boolean(form?.invited)));
	let renameOpen = $state(untrack(() => data.open === 'rename'));
	/** @type {{ link: string, expires_at: number, label: string } | null} */
	let created = $state(untrack(() => form?.invited ?? null));
	const urlOpen = $derived(data.open);
	$effect.pre(() => {
		const o = urlOpen;
		untrack(() => {
			if (o === 'invite') inviteOpen = true;
			if (o === 'rename') renameOpen = true;
		});
	});
	$effect.pre(() => {
		if (form?.invited) {
			created = form.invited;
			inviteOpen = true;
		}
		if (form?.renamed) renameOpen = false;
	});
	/** @param {MouseEvent} e @param {'invite' | 'rename'} which */
	function openDialog(e, which) {
		e.preventDefault();
		if (which === 'invite') {
			created = null;
			inviteOpen = true;
		} else renameOpen = true;
	}

	let confirmOpen = $state(false);
	let confirmText = $state({ title: '', body: '', action: '' });
	/** @type {(() => void) | null} */
	let proceed = null;
	/** @param {string} title @param {string} body @param {string} action */
	const ask = (title, body, action) =>
		confirmFirst((_, go) => {
			confirmText = { title, body, action };
			proceed = go;
			confirmOpen = true;
		});

	const snack = $derived(
		form?.revoked ? 'Invite revoked. The link no longer works.'
		: form?.removed ? `${typeof form.removed === 'string' ? form.removed : 'The member'} was removed from the workspace.`
		: form?.renamed ? `Workspace renamed to “${form.renamed}”.`
		: form?.roleChanged ? form.roleChanged
		: form?.mailChanged ? form.mailChanged
		: form && 'deleted' in form ? `${plural(Number(form.deleted), 'cloud file')} deleted. Copies on your computers are unchanged.`
		: page.url.searchParams.get('left') ? 'You left the workspace. You are back in your own.'
		: null
	);
	const dialogError = $derived(form?.error && (inviteOpen || renameOpen) ? form.error : null);
</script>

<svelte:head><title>Workspace – uk-company cloud knowledge</title></svelte:head>

<header class="page-header">
	<div>
		<span class="eyebrow">Workspace · {data.ws.personal ? 'owned by you' : `owned by ${data.ws.owner_email}`}</span>
		<h1 class="l">
			{data.ws.name}{#if owner}&nbsp;<a class="icon-button inline-icon" href="?rename=1" onclick={(e) => openDialog(e, 'rename')} title="Rename the workspace"><Icon name="edit" /><span class="visually-hidden">Rename the workspace</span></a>{/if}
		</h1>
		<p class="lead">Everyone in a workspace shares its company knowledge: each member’s plugin reads and pushes the same companies. The plan belongs to the owner.</p>
	</div>
	{#if manager && data.seats.canInvite}
		<div class="actions"><a class="button" href="?invite=1" onclick={(e) => openDialog(e, 'invite')}><Icon name="person_add" />Invite people</a></div>
	{/if}
</header>

{#if form?.error && !dialogError}
	<div class="error-summary" role="alert"><h2>There is a problem</h2><p>{form.error}</p></div>
{/if}

{#if data.seats.over}
	<div class="warning-text"><span class="icon" aria-hidden="true">!</span>
		<span>This workspace has {data.seats.used} people but the {data.plan.name} plan allows {data.seats.limit}. Everyone keeps access, but nobody new can be invited until {owner ? 'you choose a bigger plan or remove someone' : 'the owner chooses a bigger plan or removes someone'}.</span>
	</div>
{/if}

<div class="stat-grid">
	<Card title="Seats" icon="groups">
		<Meter value={data.seats.used} max={data.seats.limit} label="People in this workspace" text="{data.seats.used} of {data.seats.limit} {data.seats.limit === 1 ? 'seat' : 'seats'}" over={data.seats.over} />
		<p class="small muted">{data.plan.name} plan: {data.seatsText.toLowerCase()}, counting the owner.{data.seats.pending ? ` ${plural(data.seats.pending, 'invite')} pending.` : ''}</p>
		{#snippet actions()}{#if owner}<a class="button text small" href="/pricing">Compare plans</a>{/if}{/snippet}
	</Card>
	<Card title="Your role" icon={owner ? 'verified_user' : manager ? 'key' : 'badge'}>
		<p class="big">{roleName(data.ws.role)}</p>
		<p class="small muted">{owner
			? 'You manage the plan and billing, people, admins and the mail list, and only you can delete cloud files.'
			: manager
				? 'You can invite and remove members and manage the mail list. Only the owner manages the plan and admins, and deletes cloud files.'
				: 'You can read the knowledge and add companies and files. Only the owner can delete cloud files.'}</p>
	</Card>
	<Card title="Cloud knowledge" icon="cloud">
		<p class="big">{plural(data.files, 'file')}</p>
		<p class="small muted">{data.plan.cloud ? 'Shared by everyone here.' : 'The Free plan keeps knowledge on each computer.'}</p>
		{#snippet actions()}<a class="button text small" href={data.plan.cloud || data.files ? '/knowledge' : '/local'}>Open</a>{/snippet}
	</Card>
</div>

<section class="section" aria-labelledby="members-title">
	<div class="section-head"><h2 id="members-title">Members</h2><span class="small muted">{data.seats.used} of {data.seats.limit} seats used</span></div>
	<div class="card flush">
		<ul class="rows">
			{#each data.members as m (m.id)}
				<li class="row wrap-end">
					<Avatar email={m.email} />
					<div class="row-main">
						<div class="row-title">{m.email}{#if m.you}<Chip tone="neutral" small>You</Chip>{/if}</div>
						<div class="row-sub">Joined {dateLong(m.joined_at)}</div>
					</div>
					<div class="row-end">
						<Chip tone={m.role === 'owner' ? 'primary' : m.role === 'admin' ? 'default' : 'outlined'} small icon={m.role === 'owner' ? 'verified_user' : m.role === 'admin' ? 'key' : undefined}>{roleName(m.role)}</Chip>
						{#if owner && m.role !== 'owner'}
							<form method="POST" action="?/role" use:enhance>
								<input type="hidden" name="id" value={m.id} /><input type="hidden" name="role" value={m.role === 'admin' ? 'member' : 'admin'} />
								<button class="button text small">{m.role === 'admin' ? 'Make member' : 'Make admin'}<span class="visually-hidden"> ({m.email})</span></button>
							</form>
						{/if}
						{#if (owner && m.role !== 'owner') || (manager && m.role === 'member' && !m.you)}
							<form method="POST" action="?/remove" use:enhance={ask('Remove this member?', `${m.email} will lose access to this workspace’s knowledge at once, on the website and in Claude Code, and leaves its mail list. Their own copies stay on their computers.`, 'Remove')}>
								<input type="hidden" name="id" value={m.id} />
								<button class="button text small">Remove<span class="visually-hidden"> {m.email}</span></button>
							</form>
						{:else if !owner && m.you}
							<form method="POST" action="?/leave" use:enhance={ask('Leave this workspace?', `You will no longer see ${data.ws.name}’s knowledge. The owner can invite you again.`, 'Leave')}>
								<button class="button text small">Leave workspace</button>
							</form>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	</div>
</section>

<section class="section" aria-labelledby="mail-title">
	<div class="section-head"><h2 id="mail-title">Mail list</h2><span class="small muted">{onList} of {plural(data.members.length, 'person', 'people')} get the emails</span></div>
	<p class="muted">Who gets the plugin’s emails for this workspace: the deadline reminders and the weekly update. The plugin sends one email to everyone on the list, and to any address set with <code>ukco config --set notify_email=…</code> on that computer.</p>
	<div class="card flush">
		<ul class="rows">
			{#each data.members as m (m.id)}
				{@const can = manager || m.you}
				<li class="row wrap-end">
					<Avatar email={m.email} />
					<div class="row-main">
						<div class="row-title">{m.email}{#if m.you}<Chip tone="neutral" small>You</Chip>{/if}</div>
						<div class="row-sub">{roleName(m.role)} · {m.mail ? 'on the list' : 'not on the list'}</div>
					</div>
					<div class="row-end">
						<form method="POST" action="?/mail" use:enhance>
							<input type="hidden" name="id" value={m.id} /><input type="hidden" name="on" value={m.mail ? '0' : '1'} />
							<span class="switch-label">
								<span aria-hidden="true">Gets reminder emails</span>
								<button class="switch" role="switch" aria-checked={m.mail} disabled={!can} aria-label="Gets reminder emails: {m.email}" title={can ? undefined : 'Only the owner or an admin can change this'}></button>
							</span>
						</form>
					</div>
				</li>
			{/each}
		</ul>
	</div>
	<p class="small muted" style="margin-top: 12px">{manager
		? 'New members are not added automatically: switch them on here when they should get the emails. Everyone can take themselves off the list.'
		: 'The owner and admins choose who gets the emails. You can take yourself off the list, and back on.'}</p>
</section>

{#if manager}
	<section class="section" aria-labelledby="invites-title">
		<div class="section-head">
			<h2 id="invites-title">Invites</h2>
			{#if data.seats.canInvite}<a class="button tonal small" href="?invite=1" onclick={(e) => openDialog(e, 'invite')}><Icon name="person_add" />New invite link</a>{/if}
		</div>
		{#if !data.seats.canInvite}
			<div class="inset" style="margin-top: 0">
				{#if data.seats.limit <= 1}The Free plan is for one person. {#if owner}<a href="/pricing">Choose Starter (3 people) or Pro (10 people)</a>{:else}The owner can choose Starter (3 people) or Pro (10 people){/if} to invite others.
				{:else}Every seat on the {data.plan.name} plan is taken (pending invites count too). Revoke an invite, remove someone or {#if owner}<a href="/pricing">choose a bigger plan</a>{:else}ask the owner to choose a bigger plan{/if}.{/if}
			</div>
		{/if}
		{#if data.invites.length}
			<div class="card flush">
				<ul class="rows">
					{#each data.invites as i (i.id)}
						<li class="row wrap-end">
							<span class="row-icon"><Icon name="link" /></span>
							<div class="row-main">
								<div class="row-title">{i.label || 'Invite link'}</div>
								<div class="row-sub">Created {dateShort(i.created_at)} · expires {dateLong(i.expires_at)}</div>
							</div>
							<div class="row-end">
								<form method="POST" action="?/revoke" use:enhance>
									<input type="hidden" name="id" value={i.id} />
									<button class="button text small">Revoke<span class="visually-hidden"> {i.label || 'invite link'}</span></button>
								</form>
							</div>
						</li>
					{/each}
				</ul>
			</div>
			<p class="small muted" style="margin-top: 12px">For safety, a link is shown only once, when you create it. If it is lost, revoke it and create a new one.</p>
		{:else if data.seats.canInvite}
			<p class="muted">No pending invites. Create a link and send it to the person yourself: it works once, for {data.inviteDays} days.</p>
		{/if}
	</section>
{/if}

<section class="section" aria-labelledby="your-workspaces" id="your-workspaces-section">
	<div class="section-head"><h2 id="your-workspaces">Your workspaces</h2></div>
	<p class="muted">You can belong to several workspaces. The website works in the one you choose; the plugin uses <code>ukco cloud use &lt;id&gt;</code>.</p>
	<div class="card flush">
		<ul class="rows">
			{#each data.all as w (w.id)}
				<li class="row wrap-end">
					<span class="row-icon"><Icon name={w.personal ? 'home' : 'groups'} /></span>
					<div class="row-main">
						<div class="row-title">{w.name}{#if w.current}<Chip tone="success" small icon="check">Current</Chip>{/if}</div>
						<div class="row-sub">{w.personal ? 'Yours' : w.role === 'owner' ? 'Owner' : `${roleName(w.role)} · owned by ${w.owner_email}`} · {w.plan} · ID {w.id}</div>
					</div>
					<div class="row-end">
						{#if !w.current}
							<form method="POST" action="?/switch">
								<input type="hidden" name="id" value={w.id} /><input type="hidden" name="back" value="/workspace" />
								<button class="button outlined small">Switch<span class="visually-hidden"> to {w.name}</span></button>
							</form>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	</div>
</section>

{#if owner}
	<section class="section" aria-labelledby="delete-title">
		<div class="section-head"><h2 id="delete-title">Delete the cloud data</h2></div>
		<div class="card outlined">
			<p>Deletes every file this workspace keeps in the cloud, for every member: its knowledge and every document in UK Company Drive. Knowledge copies on your computers stay; Drive documents are gone for good, so download any you need first.</p>
			<form method="POST" action="?/deleteData" use:enhance>
				<div class="form-group">
					<label class="checkbox"><input type="checkbox" name="confirm" value="yes" disabled={!data.files} /> <span>Yes, delete all {plural(data.files, 'cloud file')} of this workspace</span></label>
				</div>
				<button class="button danger" disabled={!data.files}><Icon name="delete" />Delete cloud data</button>
			</form>
		</div>
	</section>
{/if}

<!-- Invite: a form first; after it is sent, the new link, shown this once. -->
<Dialog bind:open={inviteOpen} title={created ? 'Invite link created' : 'Invite someone'} icon={created ? 'check_circle' : 'person_add'} onclose={() => (created = null)}>
	{#if created}
		<p>Copy the link and send it to {created.label ? created.label : 'the person'} yourself. It works once and expires on <strong>{dateLong(created.expires_at)}</strong>.</p>
		<label class="visually-hidden" for="invite-link">Invite link</label>
		<textarea class="link-field" id="invite-link" readonly rows="2" spellcheck="false" value={created.link} onfocus={(e) => e.currentTarget.select()}></textarea>
		<p class="small"><strong>This is the only time the full link is shown.</strong> It is not stored, so copy it now. If it gets lost, revoke it and create another.</p>
	{:else}
		{#if dialogError}<div class="error-summary" role="alert"><p>{dialogError}</p></div>{/if}
		<p>The person signs in or creates an account, then joins this workspace. A link works once, for {data.inviteDays} days, and holds a seat until it is used or revoked.</p>
		<form method="POST" action="?/invite" id="invite-form" use:enhance>
			<div class="form-group" style="margin: 0">
				<label for="note">Who is it for? (optional)</label>
				<div class="hint">Only the owner and admins see this, for example their name or email address.</div>
				<input class="input" id="note" name="note" maxlength="120" autocomplete="off" />
			</div>
		</form>
	{/if}
	{#snippet actions()}
		{#if created}
			<CopyButton text={created.link} label="Copy link" copiedLabel="Copied" variant="tonal" />
			<button type="button" class="button" onclick={() => (inviteOpen = false)}>Done</button>
		{:else}
			<a class="button text" href="/workspace" onclick={(e) => { e.preventDefault(); inviteOpen = false; }}>Cancel</a>
			<button class="button" form="invite-form"><Icon name="link" />Create link</button>
		{/if}
	{/snippet}
</Dialog>

{#if owner}
	<Dialog bind:open={renameOpen} title="Rename the workspace" icon="edit">
		{#if dialogError}<div class="error-summary" role="alert"><p>{dialogError}</p></div>{/if}
		<form method="POST" action="?/rename" id="rename-form" use:enhance>
			<div class="form-group" style="margin: 0">
				<label for="ws-name">Workspace name</label>
				<div class="hint">Members see this name in their workspace menu. Leave it empty to use “{data.ws.owner_email}’s workspace”.</div>
				<input class="input" id="ws-name" name="name" maxlength={data.nameMax} value={data.ws.name} autocomplete="off" />
			</div>
		</form>
		{#snippet actions()}
			<a class="button text" href="/workspace" onclick={(e) => { e.preventDefault(); renameOpen = false; }}>Cancel</a>
			<button class="button" form="rename-form">Save</button>
		{/snippet}
	</Dialog>
{/if}

<Dialog bind:open={confirmOpen} title={confirmText.title} icon="warning">
	<p>{confirmText.body}</p>
	{#snippet actions()}
		<button type="button" class="button text" onclick={() => (confirmOpen = false)}>Cancel</button>
		<button type="button" class="button danger" onclick={() => { confirmOpen = false; proceed?.(); }}>{confirmText.action}</button>
	{/snippet}
</Dialog>

<Snackbar message={snack} key={form} />
