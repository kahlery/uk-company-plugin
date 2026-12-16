<script>
	// Initials on a tone picked from the email address, so a person keeps the same colour everywhere.
	/** @type {{ email: string, size?: number }} */
	let { email, size = 40 } = $props();
	const initials = $derived.by(() => {
		const local = (email.split('@')[0] || '?').replace(/[^a-zA-Z0-9._-]/g, '');
		const parts = local.split(/[._-]+/).filter(Boolean);
		return ((parts[0]?.[0] ?? '?') + (parts[1]?.[0] ?? '')).toUpperCase();
	});
	const tone = $derived([...email].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 4);
</script>

<span class="avatar t{tone}" style="width: {size}px; height: {size}px; font-size: {Math.round(size * 0.4)}px" aria-hidden="true">{initials}</span>
