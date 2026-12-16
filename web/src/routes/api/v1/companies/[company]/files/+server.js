import { json } from '@sveltejs/kit';
import { listFiles, validCompany } from '#lib/server/storage.js';
import { apiAuth, apiError } from '#lib/server/api.js';

/** @type {import('./$types').RequestHandler} */
export function GET({ request, params }) {
	const { ws, res } = apiAuth(request);
	if (res) return res;
	if (!validCompany(params.company)) return apiError(400, 'bad_company', 'Company slugs use a-z, 0-9 and -');
	return json({ company: params.company, files: listFiles(ws.id, params.company) });
}
