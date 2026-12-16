<script>
	// Determinate M3 linear progress, exposed as a meter. `text` is what a screen reader hears, e.g. "2 of 3 seats".
	/** @type {{ value: number, max: number, label: string, text: string, over?: boolean }} */
	let { value, max, label, text, over = false } = $props();
	const id = $props.id();
	const pct = $derived(max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0);
</script>

<div class="meter" class:over>
	<div class="meter-head"><span id="{id}-label">{label}</span><strong>{text}</strong></div>
	<div class="meter-track" role="meter" aria-labelledby="{id}-label" aria-valuemin="0" aria-valuemax={max} aria-valuenow={Math.min(value, max)} aria-valuetext={text}>
		{#if pct > 0}<div class="fill" style="width: max(4px, calc({pct}% - 4px))"></div>{/if}
		{#if pct < 100}<div class="rest"></div>{/if}
	</div>
</div>
