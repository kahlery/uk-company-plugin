import { json } from '@sveltejs/kit';
import { DEVICE_TTL, POLL_INTERVAL, startDevice } from '#lib/server/device.js';
import { rateLimited } from '#lib/server/auth.js';
import { apiError } from '#lib/server/api.js';

/** @type {import('./$types').RequestHandler} */
export async function POST({ request, url, getClientAddress }) {
	if (rateLimited('device:' + getClientAddress(), 20, 3600)) return apiError(429, 'rate_limited', 'Too many sign-in attempts', { retry_after: 60 });
	const body = await request.json().catch(() => ({}));
	const { deviceCode, userCode } = startDevice(String(body?.client_name ?? ''));
	const origin = (process.env.ORIGIN || url.origin).replace(/\/$/, '');
	return json({
		device_code: deviceCode,
		user_code: userCode,
		verification_uri: `${origin}/device`,
		verification_uri_complete: `${origin}/device?code=${userCode}`,
		expires_in: DEVICE_TTL,
		interval: POLL_INTERVAL
	});
}
