import { SESSION_COOKIE, userFromSession } from '#lib/server/auth.js';
import { getDb } from '#lib/server/db.js';

getDb();

/** @type {import('@sveltejs/kit').Handle} */
export async function handle({ event, resolve }) {
	event.locals.user = userFromSession(event.cookies.get(SESSION_COOKIE));
	const response = await resolve(event);
	response.headers.set('X-Frame-Options', 'DENY');
	response.headers.set('X-Content-Type-Options', 'nosniff');
	response.headers.set('Referrer-Policy', 'same-origin');
	return response;
}
