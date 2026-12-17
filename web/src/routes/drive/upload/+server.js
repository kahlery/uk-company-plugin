import { json } from '@sveltejs/kit';
import { handleUpload } from '#lib/server/driveHttp.js';

/** Upload one document from the website. The body is the raw file; ?in=<company>/<folder>&name=<name>.
 * SvelteKit's form CSRF check does not cover raw bodies, so this needs a same-origin Origin header and a custom
 * header (which a cross-site form or simple request cannot send).
 * @type {import('./$types').RequestHandler} */
export async function POST({ request, url, locals }) {
	if (!locals.user || !locals.workspace) return json({ error: 'unauthorized', message: 'Sign in again.' }, { status: 401 });
	const origin = request.headers.get('origin');
	const allowed = (process.env.ORIGIN || url.origin).replace(/\/$/, '');
	if (origin !== allowed || request.headers.get('x-ukco-upload') !== '1') {
		return json({ error: 'forbidden', message: 'Cross-site upload refused.' }, { status: 403 });
	}
	return handleUpload(request, url, locals.workspace, locals.user.id);
}
