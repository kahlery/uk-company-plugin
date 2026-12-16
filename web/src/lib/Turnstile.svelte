<script module>
	const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
	/** @type {Promise<any> | undefined} */
	let loading;

	/** Load Cloudflare's script once, only on pages that show the widget. */
	function loadTurnstile() {
		// @ts-ignore
		if (window.turnstile) return Promise.resolve(window.turnstile);
		loading ??= new Promise((resolve, reject) => {
			const s = document.createElement('script');
			s.src = SCRIPT;
			s.async = true;
			// @ts-ignore
			s.onload = () => resolve(window.turnstile);
			s.onerror = () => {
				loading = undefined;
				reject(new Error('Turnstile script did not load'));
			};
			document.head.append(s);
		});
		return loading;
	}
</script>

<script>
	/** @type {{ siteKey: string, action: string, error?: string }} */
	let { siteKey, action, error } = $props();

	/** @type {HTMLDivElement | undefined} */
	let el = $state();
	let failed = $state(false);

	$effect(() => {
		if (!siteKey || !el) return;
		const target = el;
		/** @type {string | undefined} */
		let id;
		let gone = false;
		loadTurnstile().then(
			(turnstile) => {
				if (gone) return;
				id = turnstile.render(target, {
					sitekey: siteKey,
					action,
					theme: 'auto',
					size: 'flexible',
					appearance: 'always',
					'response-field-name': 'cf-turnstile-response'
				});
			},
			() => (failed = true)
		);
		return () => {
			gone = true;
			// @ts-ignore
			if (id !== undefined) window.turnstile?.remove(id);
		};
	});
</script>

{#if siteKey}
	<div class="form-group turnstile" class:error id="turnstile-check" tabindex="-1">
		{#if error}<span class="error-message">Error: {error}</span>{/if}
		<div bind:this={el}></div>
		{#if failed}<p class="hint">The security check could not load. Check your connection and reload the page.</p>{/if}
		<noscript><p class="hint">Turn on JavaScript to complete the security check.</p></noscript>
	</div>
{/if}

<style>
	/* Same width as .input (30em at 16px); size "flexible" fills it, 300px at the least */
	.turnstile > div { max-width: 480px; min-height: 65px; }
</style>
