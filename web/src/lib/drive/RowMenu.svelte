<script>
	// A small overflow menu (⋮) for a row (documents, folders, workspace members): a <details> menu like the workspace
	// switcher, with Escape, arrow keys and a click outside to close it. An item with `action` is a form post, so it
	// works without JavaScript too (`fields` become hidden inputs, `submit` is passed to use:enhance).
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import Icon from '../Icon.svelte';
	/** @type {{ label: string, items: { label: string, icon: string, href?: string, download?: boolean, danger?: boolean, onclick?: () => void,
	 *   action?: string, fields?: Record<string, string | number>, submit?: import('@sveltejs/kit').SubmitFunction, srLabel?: string }[] }} */
	let { label, items } = $props();
	/** @type {HTMLDetailsElement | undefined} */
	let el = $state();
	const list = () => /** @type {HTMLElement[]} */ ([...(el?.querySelectorAll('.menu-item') ?? [])]);
	onMount(() => {
		/** @param {MouseEvent} e */
		const outside = (e) => {
			if (el?.open && e.target instanceof Node && !el.contains(e.target)) el.open = false;
		};
		document.addEventListener('click', outside);
		return () => document.removeEventListener('click', outside);
	});
	/** @param {KeyboardEvent} e */
	function onkeydown(e) {
		if (!el?.open) return;
		const l = list();
		const i = l.indexOf(/** @type {HTMLElement} */ (document.activeElement));
		if (e.key === 'Escape') {
			e.preventDefault();
			el.open = false;
			/** @type {HTMLElement | null} */ (el.querySelector('summary'))?.focus();
		} else if (e.key === 'ArrowDown') {
			e.preventDefault();
			l[(i + 1) % l.length]?.focus();
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			l[(i - 1 + l.length) % l.length]?.focus();
		} else if (e.key === 'Tab') el.open = false;
	}
	function pick(/** @type {(() => void) | undefined} */ fn) {
		if (el) el.open = false;
		fn?.();
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<details class="menu row-menu" bind:this={el} {onkeydown} ontoggle={() => el?.open && list()[0]?.focus()}>
	<summary class="icon-button" aria-label={label} title={label}><Icon name="more_vert" /></summary>
	<ul class="menu-list" role="menu">
		{#each items as item (item.label)}
			<li role="none">
				{#if item.action}
					<form method="POST" action={item.action} use:enhance={item.submit}>
						{#each Object.entries(item.fields ?? {}) as [k, v] (k)}<input type="hidden" name={k} value={v} />{/each}
						<button class="menu-item" class:danger={item.danger} role="menuitem" onclick={() => { if (el) el.open = false; }}><Icon name={item.icon} /><span class="text">{item.label}{#if item.srLabel}<span class="visually-hidden"> {item.srLabel}</span>{/if}</span></button>
					</form>
				{:else if item.href}
					<a class="menu-item" class:danger={item.danger} role="menuitem" href={item.href} download={item.download ? '' : undefined} onclick={() => pick()}><Icon name={item.icon} /><span class="text">{item.label}</span></a>
				{:else}
					<button type="button" class="menu-item" class:danger={item.danger} role="menuitem" onclick={() => pick(item.onclick)}><Icon name={item.icon} /><span class="text">{item.label}</span></button>
				{/if}
			</li>
		{/each}
	</ul>
</details>

<style>
	.row-menu .menu-list { min-width: 200px; }
	.row-menu summary { cursor: pointer; }
	.row-menu form { margin: 0; }
	.menu-item.danger { color: var(--md-sys-color-error); }
	@media (max-width: 599px) {
		.row-menu .menu-list { position: absolute; left: auto; right: 0; top: calc(100% + 4px); min-width: 220px; }
	}
</style>
