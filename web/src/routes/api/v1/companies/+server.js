import { json } from '@sveltejs/kit';
import { listCompanies } from '#lib/server/storage.js';
import { requireToken, apiError } from '#lib/server/api.js';

/** @type {import('./$types').RequestHandler} */
export function GET({ request }) {
	const user = requireToken(request);
	if (!user) return apiError(401, 'unauthorized', 'Sign in again');
	return json({ companies: listCompanies(user.id) });
}
