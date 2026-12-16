<script>
	// A command to run, with a copy button.
	import CopyButton from './CopyButton.svelte';
	/** @type {{ text: string, label?: string }} */
	let { text, label = 'Copy the command' } = $props();
</script>

<div class="command"><code>{text}</code><CopyButton {text} {label} /></div>
