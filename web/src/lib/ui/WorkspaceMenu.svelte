<script>
	// Workspace switcher: an M3 menu in the top bar. Built on <details>, so it opens without JavaScript; with it, the
	// menu gets arrow-key navigation, Escape, and closes on a click outside. Each workspace is a small POST form.
	import { onMount } from 'svelte';
	import Icon from '../Icon.svelte';
	/** @type {{ current: { id: number, name: string, role: string, plan: string }, workspaces: { id: number, name: string, role: string, plan: string, personal: boolean }[], back: string }} */
	let { current, workspaces, back } = $props();
	/** @type {HTMLDetailsElement | undefined} */
	let el = $state();
	const items = () => /** @type {HTMLElement[]} */ ([...(el?.querySelectorAll('.menu-item') ?? [])]);

	/** @param {KeyboardEvent} e */
	function onkeydown(e) {
		if (!el?.open) {
			if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && e.target instanceof HTMLElement && e.target.matches('summary')) {
				e.preventDefault();
				el && (el.open = true);
			}
			return;
		}
		const list = items();
		const i = list.indexOf(/** @type {HTMLElement} */ (document.activeElement));
		if (e.key === 'Escape') {
			e.preventDefault();
			el.open = false;
			/** @type {HTMLElement | null} */ (el.querySelector('summary'))?.focus();
		} else if (e.key === 'ArrowDown') {
			e.preventDefault();
			list[(i + 1) % list.length]?.focus();
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			list[(i - 1 + list.length) % list.length]?.focus();
		} else if (e.key === 'Home') {
			e.preventDefault();
			list[0]?.focus();
		} else if (e.key === 'End') {
			e.preventDefault();
			list[list.length - 1]?.focus();
		} else if (e.key === 'Tab') {
			el.open = false;
		}
	}
	function ontoggle() {
		if (el?.open) {
			const list = items();
			(list.find((x) => x.getAttribute('aria-checked') === 'true') ?? list[0])?.focus();
		}
	}
	let mounted = $state(false);
	onMount(() => {
		mounted = true;
		/** @param {MouseEvent} e */
		const outside = (e) => {
			if (el?.open && e.target instanceof Node && !el.contains(e.target)) el.open = false;
		};
		document.addEventListener('click', outside);
		return () => document.removeEventListener('click', outside);
	});
	const sub = (/** @type {{ role: string, plan: string, personal?: boolean }} */ w) => `${w.personal ? 'Yours' : w.role === 'owner' ? 'Owner' : w.role === 'admin' ? 'Admin' : 'Member'} · ${w.plan}`;
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<details class="menu" bind:this={el} {onkeydown} {ontoggle}>
	<summary class="menu-trigger" aria-haspopup="menu" title="Workspace: {current.name}">
		<span class="avatar t0" style="width: 32px; height: 32px; font-size: 14px" aria-hidden="true"><Icon name="groups" size={18} /></span>
		<span class="name"><span class="visually-hidden">Workspace: </span>{current.name}</span>
		<Icon name="expand_more" size={20} />
	</summary>
	<div class="menu-list" role="menu" aria-label="Switch workspace">
		<div class="menu-label" role="presentation">Switch workspace</div>
		{#each workspaces as w (w.id)}
			<form method="POST" action="/workspace?/switch" role="none">
				<input type="hidden" name="id" value={w.id} />
				<input type="hidden" name="back" value={back} />
				<button class="menu-item" role="menuitemradio" aria-checked={w.id === current.id} tabindex={mounted ? -1 : undefined}>
					<span class="check"><Icon name="check" size={20} /></span>
					<span class="text"><span>{w.name}</span><span class="sub">{sub(w)}</span></span>
				</button>
			</form>
		{/each}
		<div class="menu-divider" role="separator"></div>
		<a class="menu-item" role="menuitem" href="/workspace" tabindex={mounted ? -1 : undefined}><Icon name="settings" size={20} /><span class="text"><span>Manage workspace</span></span></a>
	</div>
</details>
