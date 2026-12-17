<script>
	import { enhance } from '$app/forms';
	import { confirmFirst } from '#lib/ui/confirm.js';
	import Icon from '#lib/Icon.svelte';
	import { page } from '$app/state';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import Tabs from '#lib/ui/Tabs.svelte';
	import RowMenu from '#lib/drive/RowMenu.svelte';
	import Chip from '#lib/ui/Chip.svelte';
	import Meter from '#lib/ui/Meter.svelte';
	import Dialog from '#lib/ui/Dialog.svelte';
	import EmptyState from '#lib/ui/EmptyState.svelte';
	import Snackbar from '#lib/ui/Snackbar.svelte';
	import { formatBytes } from '#lib/plans.js';
	import { dateLong, dateShort } from '#lib/format.js';
	let { data, form } = $props();

	const over = $derived(data.plan.cloud ? data.usage.bytes > data.plan.storageBytes || data.usage.companies.length > data.plan.companies : false);
	const snack = $derived(form?.planSaved ? form.planSaved : form?.revoked ? (typeof form.revoked === 'string' ? `${form.revoked} was disconnected.` : 'The plugin sign-in was removed.') : null);
	const tab = $derived.by(() => {
		const t = page.url.searchParams.get('tab') ?? (form?.planSaved ? 'admin' : 'plan');
		return ['plan', 'plugins', 'profile', ...(data.admin ? ['admin'] : [])].includes(t) ? t : 'plan';
	});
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

<PageHeader title="Account" icon="account_circle" area="account" lede={data.email}>
	{#snippet meta()}
		<Chip tone="area" small icon={data.plan.cloud ? 'cloud' : 'computer'}>{data.plan.name} plan{data.comp ? ' · complimentary' : ''}</Chip>
		<Chip tone="neutral" small icon="groups">{data.workspace.name}</Chip>
	{/snippet}
	{#snippet actions()}
		{#if data.hasBilling}
			<form method="POST" action="?/billing"><button class="button"><Icon name="payments" />Billing and invoices</button></form>
		{:else if data.workspace.owner && !data.plan.cloud}
			<a class="button" href="/pricing"><Icon name="sell" />Choose a cloud plan</a>
		{/if}
	{/snippet}
</PageHeader>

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

<Tabs label="Account" current={tab} tabs={[
	{ id: 'plan', label: 'Plan and billing', icon: 'payments', href: '?tab=plan' },
	{ id: 'plugins', label: 'Plugins', icon: 'devices', count: data.tokens.length, href: '?tab=plugins' },
	{ id: 'profile', label: 'Profile', icon: 'account_circle', href: '?tab=profile' },
	...(data.admin ? [{ id: 'admin', label: 'Administrator', icon: 'verified_user', href: '?tab=admin' }] : [])
]} />

<div class="tab-panel" role="tabpanel" id="tab-panel" aria-labelledby="tab-{tab}">
{#if tab === 'plan'}
	<section aria-labelledby="plan-title" id="plan">
		<div class="plan-hero">
			<span class="row-icon"><Icon name={data.plan.cloud ? 'cloud' : 'computer'} /></span>
			<div>
				<h2 id="plan-title" class="caption">{data.workspace.owner ? 'Your plan' : `Plan of ${data.workspace.owner_email}`}</h2>
				<p class="big">{data.plan.name} <span class="small muted">{data.comp ? 'complimentary' : `${data.plan.price}${data.plan.period ? ' ' + data.plan.period : ''}`}</span></p>
				<p class="small muted">
					{#if data.comp}{data.comp.byYou ? 'Set by you as administrator' : 'Complimentary plan set by an administrator'}.{data.status && data.status !== 'canceled' ? ` Your ${data.comp.paid} subscription is ${data.status}.` : ''}
					{:else if data.status === 'canceled'}Subscription ended.
					{:else if data.cancelAt}Cancelled: ends on {dateLong(data.cancelAt)}.
					{:else if data.status}Subscription {data.status}{data.periodEnd ? `, renews on ${dateLong(data.periodEnd)}` : ''}.
					{:else if data.workspace.owner}{data.plan.cloud ? 'Billed through Stripe.' : 'Knowledge stays on your computer.'}
					{:else}Paid by the owner. Only they can change it.{/if}
				</p>
			</div>
			{#if data.workspace.owner}<a class="button tonal small" href="/pricing">Compare plans</a>{/if}
		</div>
		<div class="summary-tiles" style="margin-top: 16px">
			<a class="summary-tile" href={data.plan.cloud ? '/knowledge' : '/local'} data-area="knowledge">
				<span class="row-icon"><Icon name="storage" /></span>
				<span class="label">Cloud knowledge</span>
				{#if data.plan.cloud}
					<span class="value">{formatBytes(data.usage.bytes)} of {formatBytes(data.plan.storageBytes)} · {data.usage.companies.length} of {data.plan.companies} {data.plan.companies === 1 ? 'company' : 'companies'}</span>
					<Meter value={data.usage.bytes} max={data.plan.storageBytes} label="Cloud storage" text="{formatBytes(data.usage.bytes)} of {formatBytes(data.plan.storageBytes)}" {over} />
				{:else}
					<span class="value">Not included: stays on your computer</span>
				{/if}
			</a>
			<a class="summary-tile" href="/drive" data-area="drive">
				<span class="row-icon"><Icon name="hard_drive" /></span>
				<span class="label">UK Company Drive</span>
				{#if data.plan.driveBytes}
					<span class="value">{formatBytes(data.drive.bytes)} of {formatBytes(data.plan.driveBytes)} · {data.drive.files} {data.drive.files === 1 ? 'document' : 'documents'}</span>
					<Meter value={data.drive.bytes} max={data.plan.driveBytes} label="Drive" text="{formatBytes(data.drive.bytes)} of {formatBytes(data.plan.driveBytes)}" over={data.drive.bytes > data.plan.driveBytes} />
				{:else}
					<span class="value">{data.drive.files ? `${formatBytes(data.drive.bytes)} from an earlier plan, uploads off` : 'Not included: with Starter and Pro'}</span>
				{/if}
			</a>
		</div>
		{#if over}
			<div class="warning-text" style="margin-top: 16px"><span class="icon" aria-hidden="true">!</span>
				<span>This workspace’s cloud knowledge is over the {data.plan.name} plan’s limits. You can still read and download it, but the plugin cannot upload more until you choose a bigger plan or remove files.</span>
			</div>
		{/if}
	</section>
{:else if tab === 'plugins'}
	<section aria-labelledby="plugins-title" id="plugins">
		<div class="section-head"><h2 id="plugins-title">Connected plugins</h2></div>
		<p class="muted">Each computer or Claude cloud session you approve gets its own sign-in. Removing one stops it at once.</p>
		{#if data.tokens.length}
			<div class="card flush">
				<ul class="rows">
					{#each data.tokens as t (t.id)}
						<li class="row">
							<span class="row-icon"><Icon name={/cloud|session/i.test(t.name) ? 'cloud' : 'computer'} /></span>
							<div class="row-main">
								<div class="row-title">{t.name}</div>
								<div class="row-sub">Approved {dateShort(t.created_at)} · {t.last_used_at ? `last used ${dateShort(t.last_used_at)}` : 'not used yet'}</div>
							</div>
							<div class="row-end">
								<RowMenu label="Actions for {t.name}" items={[{ label: 'Remove sign-in', icon: 'delete', danger: true, action: '?/revoke&tab=plugins', fields: { id: t.id }, srLabel: t.name, submit: askRemove(t) }]} />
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
{:else if tab === 'profile'}
	<section aria-labelledby="profile-title">
		<h2 id="profile-title" class="visually-hidden">Profile</h2>
		<dl class="summary-list">
			<div><dt>Email address</dt><dd>{data.email}</dd></div>
			<div><dt>Workspace</dt><dd>{data.workspace.name} · {data.workspace.owner ? 'owner' : `owned by ${data.workspace.owner_email}`}</dd><dd class="actions"><a href="/workspace?tab=settings">Change</a></dd></div>
		</dl>
		<form method="POST" action="/sign-out"><button class="button outlined"><Icon name="logout" />Sign out</button></form>
	</section>
{:else if tab === 'admin' && data.admin}
	<section aria-labelledby="admin-title" data-area="admin">
		<div class="section-head"><h2 id="admin-title">Administrator</h2><a href="/admin">All users</a></div>
		<form method="POST" action="?/adminPlan&tab=admin" class="admin-plan card" use:enhance={() => ({ update }) => update({ reset: false })}>
			<label for="admin-plan"><Icon name="verified_user" size={18} />Plan (administrator)</label>
			<p class="hint">Your own complimentary plan. It replaces the paid plan while it is set.</p>
			<div class="admin-plan-row">
				<select class="input" id="admin-plan" name="plan">
					<option value="" selected={!data.admin.override}>None (use paid plan)</option>
					{#each data.admin.plans as p (p.id)}<option value={p.id} selected={data.admin.override === p.id}>{p.name}</option>{/each}
				</select>
				<button class="button small">Set plan</button>
			</div>
		</form>
	</section>
{/if}
</div>

<Dialog bind:open={confirmOpen} title="Remove this sign-in?" icon="devices">
	<p><strong>{removing?.name}</strong> will stop syncing straight away. You can connect it again by running setup.</p>
	{#snippet actions()}
		<button type="button" class="button text" onclick={() => (confirmOpen = false)}>Cancel</button>
		<button type="button" class="button danger" onclick={() => { confirmOpen = false; proceed?.(); }}>Remove</button>
	{/snippet}
</Dialog>

<Snackbar message={snack} key={form} />

<style>
	.admin-plan { max-width: 640px; }
	.plan-hero { display: grid; grid-template-columns: 40px minmax(0, 1fr) auto; gap: var(--space-4); align-items: start; padding: var(--space-5); border-radius: var(--md-sys-shape-corner-extra-large); background: var(--md-sys-color-surface-container-low); }
	.plan-hero .caption { margin: 0 0 var(--space-1); }
	.plan-hero p { margin: 0 0 var(--space-1); }
	@media (max-width: 599px) { .plan-hero { grid-template-columns: 40px minmax(0, 1fr); } .plan-hero > .button { grid-column: 2; justify-self: start; } }
	.admin-plan label { display: flex; align-items: center; gap: 6px; margin-bottom: 8px; }
	.admin-plan-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
	.admin-plan select { height: 40px; max-width: 14em; padding: 0 12px; font: var(--md-sys-typescale-body-medium); background: var(--md-sys-color-surface); }
</style>
