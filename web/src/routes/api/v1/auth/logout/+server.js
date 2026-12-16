import { json } from '@sveltejs/kit';
import { getDb } from '#lib/server/db.js';
import { requireToken, apiError } from '#lib/server/api.js';

/** Revoke the calling plugin's token. @type {import('./$types').RequestHandler} */
export function POST({ request }) {
	const user = requireToken(request);
	if (!user) return apiError(401, 'unauthorized', 'Sign in again');
	getDb().prepare('DELETE FROM api_tokens WHERE id = ?').run(user.token_id);
	return json({ ok: true });
}
