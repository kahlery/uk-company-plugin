import { fail, redirect } from '@sveltejs/kit';
import { decide, normCode, pendingByUserCode } from '#lib/server/device.js';
import { planById } from '#lib/plans.js';

/** @type {import('./$types').PageServerLoad} */
export function load({ locals, url }) {
	const raw = url.searchParams.get('code') ?? '';
	if (!locals.user) redirect(303, '/sign-in?next=' + encodeURIComponent('/device' + (raw ? `?code=${raw}` : '')));
	const code = normCode(raw);
	const pending = code ? pendingByUserCode(code) : null;
	return {
		code: code ?? '',
		client: pending?.client_name ?? null,
		invalid: Boolean(raw) && !pending,
		email: locals.user.email,
		plan: planById(locals.user.plan).name,
		cloud: planById(locals.user.plan).cloud
	};
}

/** @type {import('./$types').Actions} */
export const actions = {
	default: async ({ request, locals }) => {
		if (!locals.user) redirect(303, '/sign-in?next=/device');
		const f = await request.formData();
		const code = normCode(String(f.get('code') ?? ''));
		const approve = f.get('decision') === 'approve';
		if (!code || !pendingByUserCode(code)) {
			return fail(400, { error: 'Enter the 8-letter code shown in Claude Code. Codes expire after 15 minutes.' });
		}
		decide(code, locals.user.id, approve);
		return { done: approve ? 'approved' : 'denied' };
	}
};
