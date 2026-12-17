// Site administrators: users with `is_admin = 1`, set only in the database (see README). An administrator can give any
// user a complimentary plan (`plan_override`) without payment. Stripe webhooks never touch `plan_override`.
import { error } from '@sveltejs/kit';
import { getDb, now } from './db.js';
import { PLANS, effectivePlanId } from '#lib/plans.js';

/** Re-read from the database on every check, so revoking admin in the database takes effect at once.
 * @param {number | null | undefined} userId */
export function isAdmin(userId) {
	if (!userId) return false;
	const r = /** @type {any} */ (getDb().prepare('SELECT is_admin FROM users WHERE id = ?').get(userId));
	return Number(r?.is_admin) === 1;
}

/** The signed-in administrator, or a 404 (not 403) so the admin pages are not revealed to anyone else.
 * @param {App.Locals} locals */
export function requireAdmin(locals) {
	if (!locals.user || !isAdmin(locals.user.id)) error(404, 'Not Found');
	return locals.user;
}

/** Users for the admin list, newest first, optionally filtered by email. @param {string} q */
export function listUsers(q = '') {
	const like = `%${q.trim().replace(/[\\%_]/g, (c) => '\\' + c)}%`;
	return /** @type {any[]} */ (
		getDb()
			.prepare(
				`SELECT u.id, u.email, u.created_at, u.plan, u.plan_override, u.is_admin, u.subscription_status,
					(SELECT COUNT(*) FROM workspace_members m JOIN workspaces w ON w.id = m.workspace_id WHERE w.owner_id = u.id) AS members,
					(SELECT COALESCE(SUM(f.size), 0) FROM files f JOIN workspaces w ON w.id = f.workspace_id WHERE w.owner_id = u.id) AS bytes
				 FROM users u WHERE u.email LIKE ? ESCAPE '\\' ORDER BY u.created_at DESC, u.id DESC LIMIT 500`
			)
			.all(like)
	).map((r) => ({
		id: Number(r.id),
		email: String(r.email),
		created_at: Number(r.created_at),
		paid_plan: String(r.plan),
		override: r.plan_override ? String(r.plan_override) : null,
		effective: effectivePlanId(r.plan_override, r.plan),
		admin: Number(r.is_admin) === 1,
		status: r.subscription_status ? String(r.subscription_status) : null,
		members: Number(r.members),
		bytes: Number(r.bytes)
	}));
}

/** Parse the plan field of an admin form: a plan id, or '' for "None (use paid plan)". Anything else is refused.
 * @param {FormDataEntryValue | null} raw @returns {string | null | undefined} undefined when invalid */
export function parseOverride(raw) {
	const v = String(raw ?? '');
	if (v === '') return null;
	return PLANS.some((p) => p.id === v) ? v : undefined;
}

/** Set or clear a user's complimentary plan, with an audit row and one log line.
 * @param {number} adminId @param {number} targetId @param {string | null} plan */
export function setPlanOverride(adminId, targetId, plan) {
	const db = getDb();
	db.exec('BEGIN IMMEDIATE');
	try {
		// Checked again inside the transaction: the caller's admin flag is re-read from the database.
		if (!isAdmin(adminId)) error(404, 'Not Found');
		const t = /** @type {any} */ (db.prepare('SELECT id, email, plan_override FROM users WHERE id = ?').get(targetId));
		if (!t) {
			db.exec('ROLLBACK');
			return null;
		}
		const old = t.plan_override ? String(t.plan_override) : null;
		if (old !== plan) {
			db.prepare('UPDATE users SET plan_override = ? WHERE id = ?').run(plan, targetId);
			db.prepare("INSERT INTO admin_audit (admin_id, target_id, action, old, new, at) VALUES (?, ?, 'plan_override', ?, ?, ?)").run(adminId, targetId, old, plan, now());
		}
		db.exec('COMMIT');
		if (old !== plan) console.log(`admin ${adminId} set plan_override of user ${targetId}: ${old ?? 'none'} -> ${plan ?? 'none'}`);
		return { email: String(t.email), old, new: plan };
	} catch (e) {
		if (db.isTransaction) db.exec('ROLLBACK');
		throw e;
	}
}
