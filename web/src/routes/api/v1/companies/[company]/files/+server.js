import { json } from '@sveltejs/kit';
import { listFiles, validCompany } from '#lib/server/storage.js';
import { requireToken, apiError } from '#lib/server/api.js';

/** @type {import('./$types').RequestHandler} */
export function GET({ request, params }) {
	const user = requireToken(request);
	if (!user) return apiError(401, 'unauthorized', 'Sign in again');
	if (!validCompany(params.company)) return apiError(400, 'bad_company', 'Company slugs use a-z, 0-9 and -');
	return json({ company: params.company, files: listFiles(user.id, params.company) });
}
