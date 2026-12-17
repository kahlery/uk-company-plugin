// Shared by the website's upload endpoint and the plugin API: turn a request into a Drive upload.
import { json } from '@sveltejs/kit';
import { DriveError, parseLocation, upload } from './drive.js';

/** The declared body length, or null when the body is chunked. @param {Request} request */
export function declaredLength(request) {
	const v = request.headers.get('content-length');
	return v !== null && /^\d+$/.test(v) ? Number(v) : null;
}

/** JSON error in the plugin's shape: { error, message, ... }. @param {DriveError} e */
export const driveErrorResponse = (e) => json({ error: e.code, message: e.message, ...e.extra }, { status: e.status });

/** @param {Request} request @param {URL} url @param {import('./workspace.js').Workspace} ws @param {number} userId */
export async function handleUpload(request, url, ws, userId) {
	const loc = parseLocation(url.searchParams.get('in') ?? url.searchParams.get('path') ?? 'general');
	if (!loc) return driveErrorResponse(new DriveError(400, 'bad_folder', 'Say where the document goes: ?in=<company or general>/<folder>.'));
	try {
		const file = await upload(
			ws,
			userId,
			{ company: loc.company, folder: loc.folder, name: url.searchParams.get('name'), replace: url.searchParams.get('replace') === '1' },
			/** @type {AsyncIterable<Uint8Array> | null} */ (/** @type {unknown} */ (request.body)),
			declaredLength(request)
		);
		return json({ file }, { status: 201 });
	} catch (e) {
		if (e instanceof DriveError) {
			return driveErrorResponse(e);
		}
		throw e;
	}
}
