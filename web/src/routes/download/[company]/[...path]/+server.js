import { error } from '@sveltejs/kit';
import { getFile, validCompany, validPath } from '#lib/server/storage.js';

/** @type {import('./$types').RequestHandler} */
export function GET({ locals, params }) {
	if (!locals.user || !locals.workspace) error(401, 'Sign in first');
	if (!validCompany(params.company) || !validPath(params.path)) error(404, 'Not found');
	const f = getFile(locals.workspace.id, params.company, params.path);
	if (!f) error(404, 'Not found');
	const name = params.path.split('/').pop() ?? 'file';
	return new Response(f.content, {
		headers: {
			'Content-Type': 'application/octet-stream',
			'Content-Disposition': `attachment; filename="${name}"`,
			'Cache-Control': 'private, no-store'
		}
	});
}
