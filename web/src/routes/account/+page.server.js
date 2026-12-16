import { fail, redirect } from '@sveltejs/kit';
import { planById } from '#lib/plans.js';
import { getDb } from '#lib/server/db.js';
import { listCompanies, usage } from '#lib/server/storage.js';
import { portal } from '#lib/server/billing.js';

/** @type {import('./$types').PageServerLoad} */
export function load({ locals }) {
	const user = locals.user;
	if (!user) redirect(303, '/sign-in?next=/account');
	const { stripePriceEnv, ...plan } = planById(user.plan);
	const tokens = /** @type {any[]} */ (
		getDb().prepare('SELECT id, name, created_at, last_used_at FROM api_tokens WHERE user_id = ? ORDER BY created_at DESC').all(user.id)
	).map((t) => ({ id: Number(t.id), name: t.name, created_at: Number(t.created_at), last_used_at: t.last_used_at ? Number(t.last_used_at) : null }));
	return {
		email: user.email,
		plan,
		status: user.subscription_status,
		periodEnd: user.current_period_end ? Number(user.current_period_end) : null,
		cancelAt: user.cancel_at ? Number(user.cancel_at) : null,
		hasBilling: Boolean(user.stripe_customer_id),
		usage: usage(user.id),
		companies: listCompanies(user.id),
		tokens
	};
}

/** @type {import('./$types').Actions} */
export const actions = {
	billing: async ({ locals, url }) => fail(400, await portal(locals.user, url)),
	revoke: async ({ request, locals }) => {
		if (!locals.user) redirect(303, '/sign-in?next=/account');
		const id = Number((await request.formData()).get('id'));
		getDb().prepare('DELETE FROM api_tokens WHERE id = ? AND user_id = ?').run(id, locals.user.id);
		return { revoked: true };
	}
};
