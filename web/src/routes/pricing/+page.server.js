import { fail } from '@sveltejs/kit';
import { PLANS } from '#lib/plans.js';
import { checkout } from '#lib/server/billing.js';
import { isAdmin } from '#lib/server/admin.js';

// Administrators give themselves a plan on the Account page; they never pay for one through Stripe.
const ADMIN_NOTE = 'You are an administrator: set your plan on the Account page.';

/** @type {import('./$types').PageServerLoad} */
export function load({ locals }) {
	return {
		plans: PLANS.map(({ stripePriceEnv, ...p }) => p),
		current: locals.user?.plan ?? null,
		admin: isAdmin(locals.user?.id),
		// In someone else's workspace, plans are for your own workspace: say so and offer to switch first.
		foreign: locals.workspace && locals.workspace.role !== 'owner' ? { owner_email: locals.workspace.owner_email } : null
	};
}

/** @type {import('./$types').Actions} */
export const actions = {
	checkout: async ({ request, locals, url }) => {
		const plan = String((await request.formData()).get('plan') ?? '');
		if (isAdmin(locals.user?.id)) return fail(400, { error: ADMIN_NOTE, admin: true });
		if (locals.workspace && locals.workspace.role !== 'owner') {
			return fail(403, { error: `You are in ${locals.workspace.owner_email}’s workspace, whose plan only its owner can change. Switch to your own workspace to choose a plan for it.`, switchable: true });
		}
		const r = await checkout(locals.user, plan, url);
		return fail(400, r);
	}
};
