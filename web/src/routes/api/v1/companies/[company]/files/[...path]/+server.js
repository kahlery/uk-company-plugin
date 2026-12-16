import { json } from '@sveltejs/kit';
import { MAX_FILE_BYTES, StorageError, deleteFile, getFile, putFile, validCompany, validPath } from '#lib/server/storage.js';
import { apiAuth, apiError } from '#lib/server/api.js';

/** @param {Request} request @param {Record<string, string>} params */
function check(request, params) {
	const { ws, res } = apiAuth(request);
	if (res) return { res };
	if (!validCompany(params.company)) return { res: apiError(400, 'bad_company', 'Company slugs use a-z, 0-9 and -') };
	if (!validPath(params.path)) return { res: apiError(400, 'bad_path', 'Paths use letters, digits, . _ - and /') };
	return { ws };
}

/** @type {import('./$types').RequestHandler} */
export function GET({ request, params }) {
	const { ws, res } = check(request, params);
	if (res) return res;
	const f = getFile(ws.id, params.company, params.path);
	if (!f) return apiError(404, 'not_found', 'No such file');
	return new Response(f.content, {
		headers: {
			'Content-Type': 'application/octet-stream',
			'X-Version': String(f.version),
			'X-Sha256': f.sha256,
			'X-Updated-At': String(f.updated_at),
			'Cache-Control': 'no-store'
		}
	});
}

/** Body is the raw file. Header X-Base-Version: the version last pulled (0 for a new file), or "*" to overwrite.
 * @type {import('./$types').RequestHandler} */
export async function PUT({ request, params }) {
	const { ws, res } = check(request, params);
	if (res) return res;
	const bv = request.headers.get('x-base-version');
	if (bv === null || !(bv === '*' || /^\d+$/.test(bv))) return apiError(400, 'base_version_required', 'Send X-Base-Version: <n> or *');
	const len = Number(request.headers.get('content-length') ?? 0);
	if (len > MAX_FILE_BYTES) return apiError(413, 'file_too_large', 'File too large');
	const content = Buffer.from(await request.arrayBuffer());
	try {
		const r = putFile(ws, params.company, params.path, content, bv === '*' ? null : Number(bv));
		return json(r);
	} catch (e) {
		if (e instanceof StorageError) return apiError(e.status, e.code, e.message, e.extra);
		throw e;
	}
}

/** @type {import('./$types').RequestHandler} */
export function DELETE({ request, params }) {
	const { ws, res } = check(request, params);
	if (res) return res;
	if (ws.role !== 'owner') return apiError(403, 'owner_only', 'Only the workspace owner can delete cloud files.');
	return deleteFile(ws.id, params.company, params.path) ? json({ deleted: true }) : apiError(404, 'not_found', 'No such file');
}
