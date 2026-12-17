import { json } from '@sveltejs/kit';
import { apiAuth, apiError } from '#lib/server/api.js';
import { DriveError, deleteFile, fileResponse, getDriveFile, moveFile, parseLocation, renameFile } from '#lib/server/drive.js';
import { driveErrorResponse } from '#lib/server/driveHttp.js';

/** Download a document (always as an attachment). ?meta=1 returns its details as JSON instead.
 * @type {import('./$types').RequestHandler} */
export function GET({ request, params, url }) {
	const { ws, res } = apiAuth(request);
	if (res) return res;
	const f = getDriveFile(ws.id, params.id);
	if (!f) return apiError(404, 'not_found', 'No such document in this workspace’s Drive.');
	if (url.searchParams.get('meta') === '1') return json({ file: f });
	return fileResponse(ws.id, f);
}

/** Rename and/or move: JSON { name?, path? }. @type {import('./$types').RequestHandler} */
export async function PATCH({ request, params }) {
	const { ws, res } = apiAuth(request);
	if (res) return res;
	/** @type {any} */
	let body;
	try {
		body = await request.json();
	} catch {
		return apiError(400, 'bad_json', 'Send JSON: { "name": "...", "path": "<company>/<folder>" }');
	}
	try {
		let f = getDriveFile(ws.id, params.id);
		if (!f) return apiError(404, 'not_found', 'No such document in this workspace’s Drive.');
		if (body?.path !== undefined) {
			const to = parseLocation(String(body.path));
			if (!to) return apiError(400, 'bad_folder', 'Path is <company or general>[/<folder>]');
			f = moveFile(ws, params.id, to.company, to.folder);
		}
		if (body?.name !== undefined) f = renameFile(ws, params.id, body.name);
		return json({ file: f });
	} catch (e) {
		if (e instanceof DriveError) return driveErrorResponse(e);
		throw e;
	}
}

/** Delete a document (workspace owner only). @type {import('./$types').RequestHandler} */
export function DELETE({ request, params }) {
	const { ws, res } = apiAuth(request);
	if (res) return res;
	try {
		return json({ deleted: true, file: deleteFile(ws, params.id) });
	} catch (e) {
		if (e instanceof DriveError) return driveErrorResponse(e);
		throw e;
	}
}
