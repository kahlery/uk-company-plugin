import { error, fail, redirect } from '@sveltejs/kit';
import { PLANS, planById } from '#lib/plans.js';
import { isAdmin, parseOverride, setPlanOverride } from '#lib/server/admin.js';
import { getDb } from '#lib/server/db.js';
import { listCompanies, usage } from '#lib/server/storage.js';
import { driveUsage } from '#lib/server/drive.js';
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
	const admin = isAdmin(user.id);
	return {
		email: user.email,
		plan,
		// A complimentary plan given by an administrator (shown on your own workspace only), and the plan you pay for.
		comp: owner && user.plan_override ? { byYou: admin, paid: planById(user.paid_plan).name } : null,
		admin: admin ? { override: user.plan_override ?? '', plans: PLANS.map((p) => ({ id: p.id, name: p.name })) } : null,
		workspace: { name: label(ws), owner, owner_email: ws.owner_email },
		status: owner ? user.subscription_status : null,
		periodEnd: owner && user.current_period_end ? Number(user.current_period_end) : null,
		cancelAt: owner && user.cancel_at ? Number(user.cancel_at) : null,
		hasBilling: owner && Boolean(user.stripe_customer_id),
		usage: usage(ws.id),
		drive: driveUsage(ws.id),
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
	// Administrators set their own complimentary plan here; the same checks and audit as /admin.
	adminPlan: async ({ request, locals }) => {
		if (!locals.user || !isAdmin(locals.user.id)) error(404, 'Not Found');
		const plan = parseOverride((await request.formData()).get('plan'));
		if (plan === undefined) return fail(400, { error: 'Choose a plan.' });
		setPlanOverride(locals.user.id, locals.user.id, plan);
		return { planSaved: plan ? `${planById(plan).name} is now your plan.` : 'Your paid plan applies again.' };
	},
	revoke: async ({ request, locals }) => {
		if (!locals.user) redirect(303, '/sign-in?next=/account');
		const id = Number((await request.formData()).get('id'));
		const t = /** @type {any} */ (getDb().prepare('SELECT name FROM api_tokens WHERE id = ? AND user_id = ?').get(id, locals.user.id));
		getDb().prepare('DELETE FROM api_tokens WHERE id = ? AND user_id = ?').run(id, locals.user.id);
		return { revoked: t ? String(t.name) : true };
	}
};
