import { apiAuth } from '#lib/server/api.js';
import { handleUpload } from '#lib/server/driveHttp.js';

/** Upload a document. Body: the raw file. ?path=<company or general>[/<folder>]&name=<file name>[&replace=1].
 * @type {import('./$types').RequestHandler} */
export async function POST({ request, url }) {
	const { ws, user, res } = apiAuth(request);
	if (res) return res;
	return handleUpload(request, url, ws, user.id);
}
