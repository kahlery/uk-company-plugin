import { error } from '@sveltejs/kit';
import { fileResponse, getDriveFile } from '#lib/server/drive.js';

/** A document of the current workspace. ?inline=1 shows a PDF or image in the browser; anything else downloads.
 * @type {import('./$types').RequestHandler} */
export function GET({ locals, params, url }) {
	if (!locals.user || !locals.workspace) error(401, 'Sign in first');
	const f = getDriveFile(locals.workspace.id, params.id);
	if (!f) error(404, 'Not found');
	return fileResponse(locals.workspace.id, f, { inline: url.searchParams.get('inline') === '1' });
}
