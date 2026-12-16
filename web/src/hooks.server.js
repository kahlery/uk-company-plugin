import { SESSION_COOKIE, userFromSession } from '#lib/server/auth.js';
import { getDb } from '#lib/server/db.js';
import { WS_COOKIE, selectWorkspace } from '#lib/server/workspace.js';

getDb();

/** @type {import('@sveltejs/kit').Handle} */
export async function handle({ event, resolve }) {
	event.locals.user = userFromSession(event.cookies.get(SESSION_COOKIE));
	// The workspace chosen in the switcher; a stale or foreign id falls back to the user's own workspace.
	event.locals.workspace = event.locals.user ? selectWorkspace(event.locals.user.id, event.cookies.get(WS_COOKIE)) : null;
	const response = await resolve(event);
	response.headers.set('X-Frame-Options', 'DENY');
	response.headers.set('X-Content-Type-Options', 'nosniff');
	response.headers.set('Referrer-Policy', 'same-origin');
	return response;
}
