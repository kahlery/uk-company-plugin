import { json } from '@sveltejs/kit';
import { listCompanies } from '#lib/server/storage.js';
import { apiAuth } from '#lib/server/api.js';

/** @type {import('./$types').RequestHandler} */
export function GET({ request }) {
	const { ws, res } = apiAuth(request);
	if (res) return res;
	return json({ companies: listCompanies(ws.id) });
}
