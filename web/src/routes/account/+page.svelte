<script>
	import { enhance } from '$app/forms';
	import { confirmFirst } from '#lib/ui/confirm.js';
	import Icon from '#lib/Icon.svelte';
	import Card from '#lib/ui/Card.svelte';
	import Chip from '#lib/ui/Chip.svelte';
	import Meter from '#lib/ui/Meter.svelte';
	import Avatar from '#lib/ui/Avatar.svelte';
	import Dialog from '#lib/ui/Dialog.svelte';
	import EmptyState from '#lib/ui/EmptyState.svelte';
	import Snackbar from '#lib/ui/Snackbar.svelte';
	import { formatBytes } from '#lib/plans.js';
	import { dateLong, dateShort } from '#lib/format.js';
	let { data, form } = $props();

	const over = $derived(data.plan.cloud ? data.usage.bytes > data.plan.storageBytes || data.usage.companies.length > data.plan.companies : false);
	const snack = $derived(form?.planSaved ? form.planSaved : form?.revoked ? (typeof form.revoked === 'string' ? `${form.revoked} was disconnected.` : 'The plugin sign-in was removed.') : null);
	/** @type {{ id: number, name: string } | null} */
	let removing = $state(null);
	let confirmOpen = $state(false);
	/** @type {(() => void) | null} */
	let proceed = null;
	/** @param {{ id: number, name: string }} t */
	const askRemove = (t) =>
		confirmFirst((_, go) => {
			removing = t;
			proceed = go;
			confirmOpen = true;
		});
</script>

<svelte:head><title>Your account – uk-company cloud knowledge</title></svelte:head>

<header class="page-header">
	<div>
		<span class="eyebrow">Account</span>
		<h1 class="l">{data.email}</h1>
		<div class="chip-row"><Chip tone="neutral" icon="groups">{data.workspace.name}</Chip></div>
	</div>
	<form method="POST" action="/sign-out" class="actions"><button class="button outlined"><Icon name="logout" />Sign out</button></form>
</header>

{#if form?.error}
	<div class="error-summary" role="alert" tabindex="-1">
		<h2>There is a problem</h2>
		<p>{form.error}</p>
		{#if form.switchable}
			<form method="POST" action="/workspace?/switch" class="button-group">
				<input type="hidden" name="id" value={data.personalId} /><input type="hidden" name="back" value="/account" />
				<button class="button small"><Icon name="swap_horiz" />Switch to your workspace</button>
			</form>
		{/if}
	</div>
{/if}

<section class="section" style="margin-top: 0" aria-labelledby="plan-title" id="plan">
	<div class="section-head"><h2 id="plan-title">Plan and billing</h2>{#if data.workspace.owner}<a href="/pricing">Compare plans</a>{/if}</div>
	<div class="stat-grid">
		<Card>
			<p class="caption">{data.workspace.owner ? 'Your plan' : `Plan of ${data.workspace.owner_email}`}</p>
			<p class="big">{data.plan.name} <span class="small muted">{data.comp ? 'complimentary' : `${data.plan.price}${data.plan.period ? ' ' + data.plan.period : ''}`}</span></p>
			<p class="small muted">
				{#if data.comp}{data.comp.byYou ? 'Set by you as administrator' : 'Complimentary plan set by an administrator'}.{data.status && data.status !== 'canceled' ? ` Your ${data.comp.paid} subscription is ${data.status}.` : ''}
				{:else if data.status === 'canceled'}Subscription ended.
				{:else if data.cancelAt}Cancelled: ends on {dateLong(data.cancelAt)}.
				{:else if data.status}Subscription {data.status}{data.periodEnd ? `, renews on ${dateLong(data.periodEnd)}` : ''}.
				{:else if data.workspace.owner}{data.plan.cloud ? '' : 'Knowledge stays on your computer.'}
				{:else}Paid by the owner. Only they can change it.{/if}
			</p>
			{#snippet actions()}
				{#if data.hasBilling}
					<form method="POST" action="?/billing"><button class="button tonal small"><Icon name="payments" />Manage billing and invoices</button></form>
				{:else if data.workspace.owner && !data.plan.cloud}
					<a class="button small" href="/pricing">Choose a cloud plan</a>
				{/if}
			{/snippet}
		</Card>
		<Card>
			<p class="caption">Cloud storage</p>
			{#if data.plan.cloud}
				<Meter value={data.usage.bytes} max={data.plan.storageBytes} label="Used" text="{formatBytes(data.usage.bytes)} of {formatBytes(data.plan.storageBytes)}" {over} />
				<p class="small muted">{data.usage.companies.length} of {data.plan.companies} {data.plan.companies === 1 ? 'company' : 'companies'} in the cloud.</p>
			{:else}
				<p class="big">Not included</p>
				<p class="small muted">On Free, knowledge stays on your computer. <a href="/local">Open it here</a>.</p>
			{/if}
		</Card>
		<Card>
			<p class="caption">UK Company Drive</p>
			{#if data.plan.driveBytes}
				<Meter value={data.drive.bytes} max={data.plan.driveBytes} label="Documents" text="{formatBytes(data.drive.bytes)} of {formatBytes(data.plan.driveBytes)}" over={data.drive.bytes > data.plan.driveBytes} />
				<p class="small muted">{data.drive.files} {data.drive.files === 1 ? 'document' : 'documents'}. <a href="/drive">Open the Drive</a>.</p>
			{:else}
				<p class="big">{data.drive.files ? formatBytes(data.drive.bytes) : 'Not included'}</p>
				<p class="small muted">{data.drive.files ? 'Stored from an earlier plan: readable, but no new uploads.' : 'Starter and Pro include storage for company documents.'} <a href="/drive">Open the Drive</a>.</p>
			{/if}
		</Card>
	</div>
	{#if data.admin}
		<form method="POST" action="?/adminPlan" class="admin-plan" use:enhance={() => ({ update }) => update({ reset: false })}>
			<label for="admin-plan"><Icon name="verified_user" size={18} />Plan (administrator)</label>
			<div class="admin-plan-row">
				<select class="input" id="admin-plan" name="plan">
					<option value="" selected={!data.admin.override}>None (use paid plan)</option>
					{#each data.admin.plans as p (p.id)}<option value={p.id} selected={data.admin.override === p.id}>{p.name}</option>{/each}
				</select>
				<button class="button tonal small">Set plan</button>
				<a class="button text small" href="/admin">All users</a>
			</div>
		</form>
	{/if}
	{#if over}
		<div class="warning-text" style="margin-top: 16px"><span class="icon" aria-hidden="true">!</span>
			<span>This workspace’s cloud knowledge is over the {data.plan.name} plan’s limits. You can still read and download it, but the plugin cannot upload more until you choose a bigger plan or remove files.</span>
		</div>
	{/if}
</section>

<section class="section" aria-labelledby="plugins-title" id="plugins">
	<div class="section-head"><h2 id="plugins-title">Connected plugins</h2></div>
	<p class="muted">Each computer or Claude cloud session you approve gets its own sign-in. Remove one you no longer use: it stops working at once.</p>
	{#if data.tokens.length}
		<div class="card flush">
			<ul class="rows">
				{#each data.tokens as t (t.id)}
					<li class="row wrap-end">
						<span class="row-icon"><Icon name={/cloud|session/i.test(t.name) ? 'cloud' : 'computer'} /></span>
						<div class="row-main">
							<div class="row-title">{t.name}</div>
							<div class="row-sub">Approved {dateShort(t.created_at)} · {t.last_used_at ? `last used ${dateShort(t.last_used_at)}` : 'not used yet'}</div>
						</div>
						<div class="row-end">
							<form method="POST" action="?/revoke" use:enhance={askRemove(t)}>
								<input type="hidden" name="id" value={t.id} />
								<button class="button text small">Remove<span class="visually-hidden"> {t.name}</span></button>
							</form>
						</div>
					</li>
				{/each}
			</ul>
		</div>
	{:else}
		<EmptyState icon="devices" title="No plugin is connected yet" level={3} compact>
			<p>Run <code>/uk-company:setup</code> in Claude Code. It opens this site with a code so you can approve the sign-in.</p>
		</EmptyState>
	{/if}
</section>

<Dialog bind:open={confirmOpen} title="Remove this sign-in?" icon="devices">
	<p><strong>{removing?.name}</strong> will stop syncing straight away. You can connect it again by running setup.</p>
	{#snippet actions()}
		<button type="button" class="button text" onclick={() => (confirmOpen = false)}>Cancel</button>
		<button type="button" class="button danger" onclick={() => { confirmOpen = false; proceed?.(); }}>Remove</button>
	{/snippet}
</Dialog>

<Snackbar message={snack} key={form} />

<style>
	.admin-plan { margin-top: 16px; padding: 12px 16px; border-radius: var(--md-sys-shape-corner-large); box-shadow: inset 0 0 0 1px var(--md-sys-color-outline-variant); }
	.admin-plan label { display: flex; align-items: center; gap: 6px; margin-bottom: 8px; }
	.admin-plan-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
	.admin-plan select { height: 40px; max-width: 14em; padding: 0 12px; font: var(--md-sys-typescale-body-medium); background: var(--md-sys-color-surface); }
</style>
