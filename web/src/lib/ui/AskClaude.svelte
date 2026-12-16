<script>
	// Something to say to Claude in Claude Code, with a copy button.
	import CopyButton from './CopyButton.svelte';
	/** @type {{ text: string }} */
	let { text } = $props();
</script>

<div class="prompt"><span class="who">Ask Claude</span><q>{text}</q><CopyButton {text} label="Copy what to ask" /></div>
