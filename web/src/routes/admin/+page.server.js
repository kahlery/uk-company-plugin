import { fail } from '@sveltejs/kit';
import { PLANS, planById } from '#lib/plans.js';
import { listUsers, parseOverride, requireAdmin, setPlanOverride } from '#lib/server/admin.js';

// Administrators only. Everyone else, signed out included, gets the ordinary 404 page, so the page is not revealed.

/** @type {import('./$types').PageServerLoad} */
export function load({ locals, url }) {
	const admin = requireAdmin(locals);
	const q = (url.searchParams.get('q') ?? '').slice(0, 200);
	return {
		q,
		me: admin.id,
		plans: PLANS.map((p) => ({ id: p.id, name: p.name })),
		users: listUsers(q).map((u) => ({ ...u, paidName: planById(u.paid_plan).name, effectiveName: planById(u.effective).name, overrideName: u.override ? planById(u.override).name : null }))
	};
}

/** @type {import('./$types').Actions} */
export const actions = {
	plan: async ({ request, locals }) => {
		const admin = requireAdmin(locals);
		const f = await request.formData();
		const target = Number(f.get('user'));
		const plan = parseOverride(f.get('plan'));
		if (!Number.isSafeInteger(target) || target <= 0 || plan === undefined) return fail(400, { error: 'Choose a user and a plan.' });
		const r = setPlanOverride(admin.id, target, plan);
		if (!r) return fail(404, { error: 'That user no longer exists.' });
		return { saved: `${r.email}: ${plan ? `${planById(plan).name} (complimentary)` : 'paid plan'}` };
	}
};
