<script>
	// M3 dialog on the native <dialog>: modal with showModal() (the rest of the page is inert, so focus stays inside),
	// Escape and the scrim close it, and focus goes back to what opened it. Without JavaScript a dialog the server
	// renders open (`open` true) shows in the page instead, so its form still works.
	import { onMount, untrack } from 'svelte';
	import Icon from '../Icon.svelte';
	/** @type {{ open?: boolean, title: string, icon?: string, id?: string, onclose?: () => void, children?: import('svelte').Snippet, actions?: import('svelte').Snippet }} */
	let { open = $bindable(false), title, icon, id, onclose, children, actions } = $props();
	const uid = $props.id();
	/** @type {HTMLDialogElement | undefined} */
	let el = $state();
	let mounted = $state(false);
	// Only the first render sets the attribute; after that showModal()/close() own it (a reactive attribute would
	// strip `open` from the modal dialog right after it opens).
	const ssrOpen = untrack(() => open) || undefined;
	/** @type {Element | null} */
	let opener = null;
	onMount(() => (mounted = true));

	$effect(() => {
		if (!el || !mounted) return;
		if (open && !el.matches(':modal')) {
			opener = document.activeElement;
			// A dialog the server rendered open is shown in the page; make it modal. Removing the attribute (rather
			// than close()) fires no close event, which would mark the dialog as closed again.
			if (el.open) el.removeAttribute('open');
			el.showModal();
			const first = /** @type {HTMLElement | null} */ (el.querySelector('[autofocus], input:not([type=hidden]), select, textarea, button'));
			first?.focus();
		} else if (!open && el.open) {
			el.close();
		}
	});

	function closed() {
		open = false;
		if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
		onclose?.();
	}
	/** Clicks on the scrim (outside the dialog box) close it. @param {MouseEvent} e */
	function backdrop(e) {
		if (e.target !== el || !el) return;
		const r = el.getBoundingClientRect();
		if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) el.close();
	}
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog bind:this={el} class="dialog" {id} open={ssrOpen} aria-labelledby="{uid}-title" onclose={closed} onclick={backdrop}>
	{#if icon}<div class="dialog-icon"><Icon name={icon} /></div>{/if}
	<h2 class="dialog-title" id="{uid}-title">{title}</h2>
	<div class="dialog-body">{@render children?.()}</div>
	{#if actions}<div class="dialog-actions">{@render actions()}</div>{/if}
</dialog>
