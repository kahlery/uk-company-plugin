// Cloudflare Turnstile bot check for the public forms (sign in, create account).
// https://developers.cloudflare.com/turnstile/get-started/server-side-validation/
//
// TURNSTILE_SECRET_KEY unset: the check is skipped (local dev, tests/e2e-plugin.sh) with a one-time warning.
// TURNSTILE_HOSTNAMES (optional, comma separated): hostnames the widget may be solved on. Defaults to the host of
// ORIGIN (or of the request URL), so a production key never accepts tokens solved on localhost.

const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
// Cloudflare's documented dummy secrets (1x… pass, 2x… fail, 3x… token spent) answer with
// hostname "example.com" and no action, so hostname and action are not compared for them.
const TEST_SECRET = /^[123]x0{30,}AA$/;

export const TURNSTILE_ERROR = 'Please complete the check and try again';

let warned = false;

/** Site key for the widget, read when the app runs (not at build time). Empty: no widget is shown. */
export const turnstileSiteKey = () => process.env.PUBLIC_TURNSTILE_SITE_KEY || '';

/**
 * Verify the `cf-turnstile-response` token of a submitted form.
 * Fails closed on a missing token, a network error or an unexpected answer.
 * @param {FormData} form
 * @param {{ action: string, remoteip: string, url: URL }} opts
 * @returns {Promise<boolean>}
 */
export async function verifyTurnstile(form, { action, remoteip, url }) {
	const secret = process.env.TURNSTILE_SECRET_KEY;
	if (!secret) {
		if (!warned) console.warn('TURNSTILE_SECRET_KEY is not set: the Turnstile bot check on forms is skipped');
		warned = true;
		return true;
	}
	const token = form.get('cf-turnstile-response');
	if (typeof token !== 'string' || !token || token.length > 2048) return false;

	/** @type {{ success?: boolean, hostname?: string, action?: string, 'error-codes'?: string[] }} */
	let result;
	try {
		const r = await fetch(SITEVERIFY, {
			method: 'POST',
			headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
			body: new URLSearchParams({ secret, response: token, remoteip }),
			signal: AbortSignal.timeout(10_000)
		});
		if (!r.ok) throw new Error(`siteverify answered ${r.status}`);
		result = await r.json();
	} catch (err) {
		console.error('Turnstile siteverify failed:', err instanceof Error ? err.message : err);
		return false;
	}
	if (result.success !== true) return false;
	if (TEST_SECRET.test(secret)) return true;
	if (result.action !== action) return false;
	return expectedHostnames(url).has(result.hostname ?? '');
}

/** @param {URL} url */
function expectedHostnames(url) {
	const list = (process.env.TURNSTILE_HOSTNAMES ?? '')
		.split(',')
		.map((h) => h.trim().toLowerCase())
		.filter(Boolean);
	if (list.length) return new Set(list);
	return new Set([new URL(process.env.ORIGIN || url.origin).hostname.toLowerCase()]);
}
