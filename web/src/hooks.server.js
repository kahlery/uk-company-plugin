import { SESSION_COOKIE, userFromSession } from '#lib/server/auth.js';
import { getDb } from '#lib/server/db.js';
import { WS_COOKIE, selectWorkspace } from '#lib/server/workspace.js';
import { cleanupPartialUploads } from '#lib/server/drive.js';

getDb();
cleanupPartialUploads();

// BODY_SIZE_LIMIT (adapter-node) is raised for Drive uploads (100 MB). Everything else keeps a small limit: knowledge
// files are at most 2 MB, forms far less.
const UPLOAD_PATHS = /^\/(drive\/upload|api\/v1\/drive\/files)\/?$/;
const SMALL_BODY = 4 * 1024 * 1024;

/** @type {import('@sveltejs/kit').Handle} */
export async function handle({ event, resolve }) {
	const len = Number(event.request.headers.get('content-length') ?? 0);
	if (len > SMALL_BODY && !UPLOAD_PATHS.test(event.url.pathname)) {
		return new Response('Request body too large', { status: 413, headers: { 'Content-Type': 'text/plain' } });
	}
	event.locals.user = userFromSession(event.cookies.get(SESSION_COOKIE));
	// The workspace chosen in the switcher; a stale or foreign id falls back to the user's own workspace.
	event.locals.workspace = event.locals.user ? selectWorkspace(event.locals.user.id, event.cookies.get(WS_COOKIE)) : null;
	const response = await resolve(event);
	// Drive previews allow their own preview page to frame them; everything else is never framed.
	if (!response.headers.has('X-Frame-Options')) response.headers.set('X-Frame-Options', 'DENY');
	response.headers.set('X-Content-Type-Options', 'nosniff');
	response.headers.set('Referrer-Policy', 'same-origin');
	return response;
}
