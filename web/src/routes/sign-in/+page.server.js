import { fail, redirect } from '@sveltejs/kit';
import { checkCredentials, rateLimited, startSession } from '#lib/server/auth.js';
import { safeNext } from '#lib/server/next.js';
import { TURNSTILE_ERROR, turnstileSiteKey, verifyTurnstile } from '#lib/server/turnstile.js';

/** @type {import('./$types').PageServerLoad} */
export function load({ locals, url }) {
	if (locals.user) redirect(303, safeNext(url.searchParams.get('next')));
	return { next: safeNext(url.searchParams.get('next')), turnstileSiteKey: turnstileSiteKey() };
}

/** @type {import('./$types').Actions} */
export const actions = {
	default: async ({ request, cookies, url, getClientAddress }) => {
		const f = await request.formData();
		const email = String(f.get('email') ?? '').trim();
		const password = String(f.get('password') ?? '');
		const next = safeNext(String(f.get('next') ?? ''));
		if (rateLimited('signin:' + getClientAddress(), 10, 300) || rateLimited('signin:' + email.toLowerCase(), 10, 300)) {
			return fail(429, { email, error: 'Too many attempts. Wait 5 minutes and try again.' });
		}
		if (!email || !password) return fail(400, { email, error: 'Enter your email address and password' });
		if (!(await verifyTurnstile(f, { action: 'login', remoteip: getClientAddress(), url }))) {
			return fail(400, { email, error: TURNSTILE_ERROR, field: 'turnstile-check' });
		}
		const user = checkCredentials(email, password);
		if (!user) return fail(400, { email, error: 'Email address or password is not correct' });
		startSession(cookies, user.id, url.protocol === 'https:');
		redirect(303, next);
	}
};
