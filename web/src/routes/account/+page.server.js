import { fail, redirect } from '@sveltejs/kit';
import { planById } from '#lib/plans.js';
import { getDb } from '#lib/server/db.js';
import { listCompanies, usage } from '#lib/server/storage.js';
import { portal } from '#lib/server/billing.js';
import { label, personalWorkspace } from '#lib/server/workspace.js';

/** @type {import('./$types').PageServerLoad} */
export function load({ locals }) {
	const user = locals.user;
	const ws = locals.workspace;
	if (!user || !ws) redirect(303, '/sign-in?next=/account');
	// Plan, usage and limits are the current workspace's; billing is only for the workspace you own.
	const { stripePriceEnv, ...plan } = planById(ws.plan);
	const owner = ws.role === 'owner';
	const tokens = /** @type {any[]} */ (
		getDb().prepare('SELECT id, name, created_at, last_used_at FROM api_tokens WHERE user_id = ? ORDER BY created_at DESC').all(user.id)
	).map((t) => ({ id: Number(t.id), name: t.name, created_at: Number(t.created_at), last_used_at: t.last_used_at ? Number(t.last_used_at) : null }));
	return {
		email: user.email,
		plan,
		workspace: { name: label(ws), owner, owner_email: ws.owner_email },
		status: owner ? user.subscription_status : null,
		periodEnd: owner && user.current_period_end ? Number(user.current_period_end) : null,
		cancelAt: owner && user.cancel_at ? Number(user.cancel_at) : null,
		hasBilling: owner && Boolean(user.stripe_customer_id),
		usage: usage(ws.id),
		companies: listCompanies(ws.id),
		personalId: personalWorkspace(user.id).id,
		tokens
	};
}

/** @type {import('./$types').Actions} */
export const actions = {
	billing: async ({ locals, url }) => {
		if (locals.workspace && locals.workspace.role !== 'owner') {
			return fail(403, { error: `Only the workspace owner (${locals.workspace.owner_email}) manages its plan and billing. Switch to your own workspace to manage yours.`, switchable: true });
		}
		return fail(400, await portal(locals.user, url));
	},
	revoke: async ({ request, locals }) => {
		if (!locals.user) redirect(303, '/sign-in?next=/account');
		const id = Number((await request.formData()).get('id'));
		const t = /** @type {any} */ (getDb().prepare('SELECT name FROM api_tokens WHERE id = ? AND user_id = ?').get(id, locals.user.id));
		getDb().prepare('DELETE FROM api_tokens WHERE id = ? AND user_id = ?').run(id, locals.user.id);
		return { revoked: t ? String(t.name) : true };
	}
};
