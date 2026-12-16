import { fail, redirect } from '@sveltejs/kit';
import { createUser, rateLimited, startSession, validEmail } from '#lib/server/auth.js';
import { getDb } from '#lib/server/db.js';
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
		/** @type {Record<string, string>} */
		const errors = {};
		if (!validEmail(email)) errors.email = 'Enter an email address in the correct format, like name@example.com';
		if (password.length < 10) errors.password = 'Password must be 10 characters or more';
		else if (password.length > 200) errors.password = 'Password must be 200 characters or fewer';
		if (Object.keys(errors).length) return fail(400, { email, errors });
		if (!(await verifyTurnstile(f, { action: 'signup', remoteip: getClientAddress(), url }))) {
			return fail(400, { email, errors: { 'turnstile-check': TURNSTILE_ERROR } });
		}
		if (rateLimited('signup:' + getClientAddress(), 5, 3600)) return fail(429, { email, errors: { email: 'Too many new accounts from this address. Try again later.' } });
		if (getDb().prepare('SELECT 1 FROM users WHERE email = ?').get(email)) {
			return fail(400, { email, errors: { email: 'An account with this email address already exists. Sign in instead.' } });
		}
		const id = createUser(email, password);
		startSession(cookies, id, url.protocol === 'https:');
		redirect(303, next);
	}
};
