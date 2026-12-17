<script>
	// Tabs as links (?tab=…), so they work without JavaScript and the server renders the chosen panel. With
	// JavaScript they follow the WAI-ARIA tabs pattern: one tab stop, arrow keys, Home and End move between tabs,
	// Enter or Space opens one (manual activation, because each tab loads its panel).
	import { onMount } from 'svelte';
	import Icon from '../Icon.svelte';
	/** @type {{ tabs: { id: string, label: string, icon?: string, count?: number | string, href: string }[], current: string, label: string, panelId?: string }} */
	let { tabs, current, label, panelId = 'tab-panel' } = $props();
	let ready = $state(false);
	onMount(() => (ready = true));
	/** @param {KeyboardEvent} e */
	function onkeydown(e) {
		const list = /** @type {HTMLElement[]} */ ([...(/** @type {HTMLElement} */ (e.currentTarget).querySelectorAll('[role="tab"]'))]);
		const i = list.indexOf(/** @type {HTMLElement} */ (document.activeElement));
		if (i < 0) return;
		let j = -1;
		if (e.key === 'ArrowRight') j = (i + 1) % list.length;
		else if (e.key === 'ArrowLeft') j = (i - 1 + list.length) % list.length;
		else if (e.key === 'Home') j = 0;
		else if (e.key === 'End') j = list.length - 1;
		else if (e.key === ' ') {
			e.preventDefault();
			list[i].click();
			return;
		}
		if (j >= 0) {
			e.preventDefault();
			list[j].focus();
		}
	}
</script>

<!-- svelte-ignore a11y_interactive_supports_focus -->
<div class="tabs" role="tablist" aria-label={label} {onkeydown}>
	{#each tabs as t (t.id)}
		{@const on = t.id === current}
		<a
			class="tab"
			role="tab"
			id="tab-{t.id}"
			href={t.href}
			aria-selected={on}
			aria-controls={on ? panelId : undefined}
			tabindex={ready ? (on ? 0 : -1) : undefined}
			data-sveltekit-noscroll
			data-sveltekit-replacestate
		>{#if t.icon}<Icon name={t.icon} size={20} filled={on} />{/if}<span>{t.label}</span>{#if t.count !== undefined}<span class="tab-count">{t.count}</span>{/if}</a>
	{/each}
</div>
