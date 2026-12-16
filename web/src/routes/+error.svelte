<script>
	import { page } from '$app/state';
</script>

<svelte:head><title>{page.status === 404 ? 'Page not found' : 'Sorry, there is a problem with the service'} – uk-company cloud knowledge</title></svelte:head>

{#if page.status === 404}
	<h1 class="l">Page not found</h1>
	<p>If you typed the web address, check it is correct.</p>
	<p><a href="/knowledge">Go to your knowledge</a></p>
{:else}
	<h1 class="l">Sorry, there is a problem with the service</h1>
	<p>Try again later.</p>
{/if}
