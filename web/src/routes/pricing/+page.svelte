<script>
	import { formatBytes, seatsLabel } from '#lib/plans.js';
	let { data, form } = $props();
</script>

<svelte:head><title>Plans – uk-company cloud knowledge</title></svelte:head>

{#if form?.error}
	<div class="error-summary" role="alert"><h2>There is a problem</h2><p>{form.error}</p></div>
{/if}

<h1 class="l">Choose a plan</h1>
<p class="lead">Free keeps your knowledge on your computer. A cloud plan shares it with every computer and Claude session you sign in.</p>

<div class="plans">
	{#each data.plans as plan}
		<section class="plan" class:current={data.current === plan.id} class:featured={plan.id === 'starter' && data.current !== 'starter'}>
			<h3>{plan.name} {#if data.current === plan.id}<strong class="tag green">Your plan</strong>{/if}</h3>
			<p class="price">{plan.price} {#if plan.period}<span>{plan.period}</span>{/if}</p>
			<p class="small muted">{plan.summary}</p>
			<ul class="small">
				{#each plan.features as f}<li>{f}</li>{/each}
			</ul>
			{#if plan.id === 'free'}
				{#if !data.current}<a class="button secondary" href="/create-account">Create a free account</a>{/if}
			{:else if data.current !== plan.id}
				<form method="POST" action="?/checkout">
					<input type="hidden" name="plan" value={plan.id} />
					<button class="button">{data.current && data.current !== 'free' ? `Switch to ${plan.name}` : `Choose ${plan.name}`}</button>
				</form>
			{/if}
		</section>
	{/each}
</div>

<p class="small">Plans renew every month until you cancel. If you are a consumer, you have 14 days to cancel and get a refund for the unused part. See the <a href="/terms#cancelling">Terms</a> for cancelling, refunds and your 14-day right to cancel.</p>

<table class="table">
	<caption>Limits</caption>
	<thead><tr><th scope="col">Plan</th><th scope="col">Cloud storage</th><th scope="col">Companies in the cloud</th><th scope="col">People</th><th scope="col">Price</th></tr></thead>
	<tbody>
		{#each data.plans as plan}
			<tr>
				<th scope="row">{plan.name}</th>
				<td>{plan.cloud ? formatBytes(plan.storageBytes) : 'None, local only'}</td>
				<td>{plan.cloud ? plan.companies : '–'}</td>
				<td>{seatsLabel(plan)}</td>
				<td>{plan.price} {plan.period}</td>
			</tr>
		{/each}
	</tbody>
</table>

<p class="small">People share the owner’s workspace and its cloud knowledge, and count towards the plan’s limit, including the owner. Invite them on the <a href="/workspace">Workspace</a> page.</p>

<p class="small muted">Payments are handled by Stripe. You can cancel at any time on the Account page; your cloud knowledge stays readable, and you can pull it back to your computer.</p>
