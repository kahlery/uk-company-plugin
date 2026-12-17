import { json } from '@sveltejs/kit';
import { apiAuth, apiError } from '#lib/server/api.js';
import { DriveError, createFolder, deleteFolder, parseLocation } from '#lib/server/drive.js';
import { driveErrorResponse } from '#lib/server/driveHttp.js';

/** Create a folder: JSON { path: "<company>/<folder>" }. @type {import('./$types').RequestHandler} */
export async function POST({ request }) {
	const { ws, res } = apiAuth(request);
	if (res) return res;
	const body = /** @type {any} */ (await request.json().catch(() => ({})));
	const loc = parseLocation(String(body?.path ?? ''));
	if (!loc || !loc.folder) return apiError(400, 'bad_folder', 'Path is <company or general>/<folder>');
	try {
		return json({ path: `${loc.company}/${createFolder(ws, loc.company, loc.folder)}` }, { status: 201 });
	} catch (e) {
		if (e instanceof DriveError) return driveErrorResponse(e);
		throw e;
	}
}

/** Delete a folder and everything in it (owner only): ?path=<company>/<folder>. @type {import('./$types').RequestHandler} */
export function DELETE({ request, url }) {
	const { ws, res } = apiAuth(request);
	if (res) return res;
	const loc = parseLocation(url.searchParams.get('path') ?? '');
	if (!loc || !loc.folder) return apiError(400, 'bad_folder', 'Path is <company or general>/<folder>');
	try {
		return json({ deleted: true, files: deleteFolder(ws, loc.company, loc.folder) });
	} catch (e) {
		if (e instanceof DriveError) return driveErrorResponse(e);
		throw e;
	}
}
