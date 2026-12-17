<script>
	import { enhance } from '$app/forms';
	import Icon from '#lib/Icon.svelte';
	import Chip from '#lib/ui/Chip.svelte';
	import EmptyState from '#lib/ui/EmptyState.svelte';
	import Snackbar from '#lib/ui/Snackbar.svelte';
	import { formatBytes } from '#lib/plans.js';
	import { dateShort, plural } from '#lib/format.js';
	let { data, form } = $props();

	const comped = $derived(data.users.filter((u) => u.override).length);
	/** @param {string} id */
	const tone = (id) => (id === 'free' ? 'local' : 'cloud');
</script>

<svelte:head><title>Admin – uk-company cloud knowledge</title></svelte:head>

<header class="page-header">
	<div>
		<span class="eyebrow">Administrator</span>
		<h1 class="l">Users and plans</h1>
		<p class="lead">Give anyone a complimentary plan without payment. It wins over their Stripe plan, and Stripe events never change it.</p>
		<div class="chip-row">
			<Chip tone="neutral" icon="person_add">{plural(data.users.length, 'user')}{data.q ? ' found' : ''}</Chip>
			<Chip tone="neutral" icon="verified_user">{plural(comped, 'complimentary plan')}</Chip>
		</div>
	</div>
</header>

{#if form?.error}
	<div class="error-summary" role="alert" tabindex="-1">
		<h2>There is a problem</h2>
		<p>{form.error}</p>
	</div>
{/if}

<form method="GET" role="search" action="/admin" class="search-row" style="max-width: none; margin-bottom: 24px">
	<div class="search-field">
		<label for="q" class="visually-hidden">Search users by email</label>
		<input class="input" id="q" name="q" type="search" value={data.q} placeholder="Search by email" />
	</div>
	<button class="button tonal">Search</button>
	{#if data.q}<a class="button text" href="/admin">Clear</a>{/if}
</form>

{#if data.users.length}
	<div class="table-scroll">
		<table class="table admin-table">
			<caption class="visually-hidden">Users</caption>
			<thead>
				<tr>
					<th scope="col">User</th>
					<th scope="col">Stripe plan</th>
					<th scope="col">Override</th>
					<th scope="col">Effective plan</th>
					<th scope="col" class="num">People</th>
					<th scope="col" class="num">Storage</th>
					<th scope="col">Set plan</th>
				</tr>
			</thead>
			<tbody>
				{#each data.users as u (u.id)}
					<tr>
						<th scope="row">
							<div class="who">{u.email}{#if u.admin}<Chip tone="primary" small icon="verified_user">Admin</Chip>{/if}{#if u.id === data.me}<span class="muted small">(you)</span>{/if}</div>
							<div class="small muted">Joined {dateShort(u.created_at)} · ID {u.id}</div>
						</th>
						<td>{u.paidName}{#if u.status}<div class="small muted">{u.status}</div>{/if}</td>
						<td>{#if u.overrideName}<Chip tone="success" small icon="check">{u.overrideName}</Chip>{:else}<span class="muted">None</span>{/if}</td>
						<td><Chip tone={tone(u.effective)} small icon={u.effective === 'free' ? 'computer' : 'cloud'}>{u.effectiveName}</Chip></td>
						<td class="num">{u.members}</td>
						<td class="num">{u.bytes ? formatBytes(u.bytes) : '–'}</td>
						<td>
							<form method="POST" action="?/plan" class="set-plan" use:enhance={() => ({ update }) => update({ reset: false })}>
								<input type="hidden" name="user" value={u.id} />
								<label class="visually-hidden" for="plan-{u.id}">Plan for {u.email}</label>
								<select class="input select" id="plan-{u.id}" name="plan">
									<option value="" selected={!u.override}>None (use paid plan)</option>
									{#each data.plans as p (p.id)}<option value={p.id} selected={u.override === p.id}>{p.name}</option>{/each}
								</select>
								<button class="button tonal small">Save<span class="visually-hidden"> plan for {u.email}</span></button>
							</form>
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
	{#if data.users.length >= 500}<p class="small muted">Showing the newest 500. Search by email to find others.</p>{/if}
{:else}
	<EmptyState icon="search" title="No users match “{data.q}”" level={2} compact>
		<p><a href="/admin">Show everyone</a></p>
	</EmptyState>
{/if}

<p class="small muted"><Icon name="info" size={18} /> Administrators are set in the database only. Every change is logged and kept in the audit table.</p>

<Snackbar message={form?.saved ? `Saved. ${form.saved}.` : null} key={form} />

<style>
	.admin-table { min-width: 960px; }
	.admin-table :global(th), .admin-table :global(td) { padding-left: 10px; padding-right: 10px; }
	.admin-table :global(tr > :first-child) { padding-left: 20px; }
	.admin-table :global(tr > :last-child) { padding-right: 16px; }
	.admin-table .num { white-space: nowrap; }
	.who { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; overflow-wrap: anywhere; }
	.set-plan { display: flex; align-items: center; gap: 8px; }
	.select { width: auto; height: 40px; max-width: none; padding: 0 12px; font: var(--md-sys-typescale-body-medium); background: var(--md-sys-color-surface); }
</style>
