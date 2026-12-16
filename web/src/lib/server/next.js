/** A same-site path to go to after sign-in; anything else falls back to the dashboard. @param {string | null} n */
export function safeNext(n) {
	return n && /^\/(?![/\\])[\w\-./?=&%]*$/.test(n) ? n : '/dashboard';
}
