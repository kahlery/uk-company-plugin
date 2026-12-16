<script>
	import { page } from '$app/state';
	import Icon from '#lib/Icon.svelte';
</script>

<svelte:head><title>{page.status === 404 ? 'Page not found' : 'Sorry, there is a problem with the service'} – uk-company cloud knowledge</title></svelte:head>

<div class="auth">
	<div class="auth-card" style="text-align: center">
		<span class="empty-icon" style="margin: 0 auto 16px"><Icon name={page.status === 404 ? 'search' : 'error'} /></span>
		{#if page.status === 404}
			<h1>Page not found</h1>
			<p class="sub">If you typed the web address, check it is correct. If you followed a link to a company or file, it may be in another workspace: switch workspace in the menu at the top.</p>
			<div class="button-group" style="justify-content: center; margin: 0"><a class="button" href="/knowledge">Go to your knowledge</a><a class="button text" href="/">Home</a></div>
		{:else}
			<h1>Sorry, there is a problem with the service</h1>
			<p class="sub">Try again later.</p>
		{/if}
	</div>
</div>
