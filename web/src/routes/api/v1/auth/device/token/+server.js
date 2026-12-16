import { json } from '@sveltejs/kit';
import { pollDevice } from '#lib/server/device.js';
import { apiError } from '#lib/server/api.js';

/** @type {import('./$types').RequestHandler} */
export async function POST({ request }) {
	const body = await request.json().catch(() => ({}));
	const code = String(body?.device_code ?? '');
	if (!code) return apiError(400, 'invalid_request', 'device_code is required');
	const r = pollDevice(code);
	if ('error' in r) return apiError(400, /** @type {string} */ (r.error));
	return json({ access_token: r.token, token_type: 'bearer' });
}
