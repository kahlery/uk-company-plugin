import { fail } from '@sveltejs/kit';
import { PLANS } from '#lib/plans.js';
import { checkout } from '#lib/server/billing.js';

/** @type {import('./$types').PageServerLoad} */
export function load({ locals }) {
	return {
		plans: PLANS.map(({ stripePriceEnv, ...p }) => p),
		current: locals.user?.plan ?? null
	};
}

/** @type {import('./$types').Actions} */
export const actions = {
	checkout: async ({ request, locals, url }) => {
		const plan = String((await request.formData()).get('plan') ?? '');
		const r = await checkout(locals.user, plan, url);
		return fail(400, r);
	}
};
