// Workspaces: every user owns one personal workspace and can be a member of others. Cloud knowledge (files) belongs
// to a workspace; the workspace's plan is its owner's plan. Every query here is scoped by membership.
import { getDb, now, ensurePersonalWorkspaces, defaultWorkspaceName } from './db.js';
import { randomToken, sha256 } from './auth.js';
import { PLANS, planById } from '#lib/plans.js';
import { deleteAllDrive } from './drive.js';

export const WS_COOKIE = 'ukco_ws';
export const INVITE_DAYS = 7;

/** Roles: the owner (billing, plan, renaming, deleting cloud files, changing roles), admins (invite and remove members,
 * manage the mail list) and members. @typedef {'owner' | 'admin' | 'member'} Role */

/** @typedef {{ id: number, name: string, owner_id: number, owner_email: string, role: Role,
 *   plan: string, personal: boolean }} Workspace */

/** @param {any} r @param {number} userId @returns {Workspace} */
const shape = (r, userId) => ({
	id: Number(r.id),
	name: r.name,
	owner_id: Number(r.owner_id),
	owner_email: r.owner_email,
	role: r.role,
	plan: r.plan,
	personal: Number(r.owner_id) === userId
});

// The workspace's plan is its owner's effective plan: an administrator's override wins over the paid one.
const PLAN_IDS = `(${PLANS.map((p) => `'${p.id}'`).join(', ')})`;
const OWNER_PLAN = `CASE WHEN o.plan_override IN ${PLAN_IDS} THEN o.plan_override ELSE o.plan END AS plan`;
const SELECT = `SELECT w.id, w.name, w.owner_id, o.email AS owner_email, ${OWNER_PLAN}, m.role
	FROM workspace_members m JOIN workspaces w ON w.id = m.workspace_id JOIN users o ON o.id = w.owner_id`;

/** The user's own workspace, created if it is missing. @param {number} userId */
export function personalWorkspace(userId) {
	const db = getDb();
	let r = db.prepare(`${SELECT} WHERE m.user_id = ? AND w.owner_id = ?`).get(userId, userId);
	if (!r) {
		ensurePersonalWorkspaces(db);
		r = db.prepare(`${SELECT} WHERE m.user_id = ? AND w.owner_id = ?`).get(userId, userId);
	}
	return shape(r, userId);
}

/** A workspace the user belongs to, or null. @param {number} userId @param {number} wsId */
export function membership(userId, wsId) {
	if (!Number.isSafeInteger(wsId) || wsId <= 0) return null;
	const r = getDb().prepare(`${SELECT} WHERE m.user_id = ? AND w.id = ?`).get(userId, wsId);
	return r ? shape(r, userId) : null;
}

/** All workspaces of a user, their own first. @param {number} userId */
export function workspacesOf(userId) {
	personalWorkspace(userId);
	return /** @type {any[]} */ (getDb().prepare(`${SELECT} WHERE m.user_id = ? ORDER BY (w.owner_id = ?) DESC, w.name`).all(userId, userId)).map((r) =>
		shape(r, userId)
	);
}

/** The workspace selected by a cookie or header value, falling back to the personal one.
 * @param {number} userId @param {string | null | undefined} raw */
export function selectWorkspace(userId, raw) {
	return (raw && membership(userId, Number(raw))) || personalWorkspace(userId);
}

/** Display name: the workspace's name (by default "<owner email>’s workspace"; the owner can rename it). @param {Workspace} ws */
export const label = (ws) => ws.name || defaultWorkspaceName(ws.owner_email);

export const NAME_MAX = 60;

/** Rename a workspace (owner only). An empty name goes back to the default. @param {Workspace} ws @param {string} name */
export function renameWorkspace(ws, name) {
	requireOwner(ws);
	const clean = name.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
	if (clean.length > NAME_MAX) throw new WorkspaceError(400, `Workspace name must be ${NAME_MAX} characters or fewer`);
	const value = clean || defaultWorkspaceName(ws.owner_email);
	getDb().prepare('UPDATE workspaces SET name = ? WHERE id = ?').run(value, ws.id);
	return value;
}

/** Members, the owner first, then admins; `mail` = on the workspace's mail list. @param {number} wsId */
export function members(wsId) {
	return /** @type {any[]} */ (
		getDb()
			.prepare(
				`SELECT u.id, u.email, m.role, m.joined_at, (l.user_id IS NOT NULL) AS mail
				 FROM workspace_members m JOIN users u ON u.id = m.user_id
				 LEFT JOIN workspace_mail_list l ON l.workspace_id = m.workspace_id AND l.user_id = m.user_id
				 WHERE m.workspace_id = ? ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, m.joined_at`
			)
			.all(wsId)
	).map((r) => ({ id: Number(r.id), email: r.email, role: /** @type {Role} */ (r.role), joined_at: Number(r.joined_at), mail: Number(r.mail) === 1 }));
}

/** @param {number} wsId */
export function memberCount(wsId) {
	return Number(/** @type {any} */ (getDb().prepare('SELECT COUNT(*) AS n FROM workspace_members WHERE workspace_id = ?').get(wsId)).n);
}

/** Invites that can still be accepted. @param {number} wsId */
export function pendingInvites(wsId) {
	return /** @type {any[]} */ (
		getDb()
			.prepare('SELECT id, label, created_at, expires_at FROM workspace_invites WHERE workspace_id = ? AND used_at IS NULL AND revoked_at IS NULL AND expires_at > ? ORDER BY created_at DESC')
			.all(wsId, now())
	).map((r) => ({ id: Number(r.id), label: r.label, created_at: Number(r.created_at), expires_at: Number(r.expires_at) }));
}

/** Seats in use (members) and seats the plan allows. @param {Workspace} ws */
export function seats(ws) {
	const plan = planById(ws.plan);
	const used = memberCount(ws.id);
	const pending = pendingInvites(ws.id).length;
	return { used, pending, limit: plan.seats, canInvite: used + pending < plan.seats, over: used > plan.seats };
}

export class WorkspaceError extends Error {
	/** @param {number} status @param {string} message */
	constructor(status, message) {
		super(message);
		this.status = status;
	}
}

/** @param {Workspace} ws */
function requireOwner(ws) {
	if (ws.role !== 'owner') throw new WorkspaceError(403, 'Only the workspace owner can do this.');
}

/** The owner or an admin: invites, removing members, the mail list. @param {Workspace} ws */
export const canManage = (ws) => ws.role === 'owner' || ws.role === 'admin';

/** @param {Workspace} ws */
function requireManager(ws) {
	if (!canManage(ws)) throw new WorkspaceError(403, 'Only the workspace owner or an admin can do this.');
}

/** Creates a single-use invite and returns its token. Only the SHA-256 hash is stored, so the link can be shown
 * once, now, and never again. @param {Workspace} ws @param {number} userId @param {string} note */
export function createInvite(ws, userId, note) {
	requireManager(ws);
	const db = getDb();
	db.exec('BEGIN IMMEDIATE');
	try {
		const s = seats(ws);
		if (!s.canInvite) {
			throw new WorkspaceError(
				402,
				s.limit <= 1
					? 'The Free plan is for one person. Choose Starter or Pro to invite people.'
					: `Your ${planById(ws.plan).name} plan allows ${s.limit} people, counting you and pending invites. Remove someone, revoke an invite or choose a bigger plan.`
			);
		}
		const token = randomToken(24);
		const t = now();
		db.prepare('INSERT INTO workspace_invites (workspace_id, token_hash, label, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)').run(
			ws.id,
			sha256(token),
			note.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 120),
			userId,
			t,
			t + INVITE_DAYS * 86400
		);
		db.exec('COMMIT');
		return { token, expires_at: t + INVITE_DAYS * 86400 };
	} catch (e) {
		if (db.isTransaction) db.exec('ROLLBACK');
		throw e;
	}
}

/** @param {Workspace} ws @param {number} inviteId */
export function revokeInvite(ws, inviteId) {
	requireManager(ws);
	return getDb().prepare('UPDATE workspace_invites SET revoked_at = ? WHERE id = ? AND workspace_id = ? AND used_at IS NULL AND revoked_at IS NULL').run(now(), inviteId, ws.id).changes > 0;
}

/** The invite behind a link, with why it cannot be used (if so). @param {string} token */
export function inviteByToken(token) {
	if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
	const r = /** @type {any} */ (
		getDb()
			.prepare(`SELECT i.*, w.name, w.owner_id, o.email AS owner_email, ${OWNER_PLAN} FROM workspace_invites i JOIN workspaces w ON w.id = i.workspace_id JOIN users o ON o.id = w.owner_id WHERE i.token_hash = ?`)
			.get(sha256(token))
	);
	if (!r) return null;
	const problem = r.revoked_at ? 'revoked' : r.used_at ? 'used' : Number(r.expires_at) <= now() ? 'expired' : null;
	return { id: Number(r.id), workspace_id: Number(r.workspace_id), workspace_name: r.name || defaultWorkspaceName(r.owner_email), owner_email: r.owner_email, owner_id: Number(r.owner_id), label: r.label, plan: r.plan, expires_at: Number(r.expires_at), problem };
}

/** Join a workspace with an invite link. Single use; the seat limit is checked again. @param {string} token @param {number} userId */
export function acceptInvite(token, userId) {
	const db = getDb();
	db.exec('BEGIN IMMEDIATE');
	try {
		const inv = inviteByToken(token);
		if (!inv) throw new WorkspaceError(404, 'This invite link is not valid.');
		if (inv.problem) throw new WorkspaceError(410, `This invite link was already ${inv.problem === 'used' ? 'used' : inv.problem}. Ask the workspace owner for a new one.`);
		if (membership(userId, inv.workspace_id)) throw new WorkspaceError(409, 'You are already a member of this workspace.');
		const limit = planById(inv.plan).seats;
		if (memberCount(inv.workspace_id) >= limit) throw new WorkspaceError(402, 'This workspace is full: its plan has no free places. Ask the owner to choose a bigger plan or remove someone.');
		const t = now();
		db.prepare('UPDATE workspace_invites SET used_by = ?, used_at = ? WHERE id = ? AND used_at IS NULL').run(userId, t, inv.id);
		db.prepare("INSERT INTO workspace_members (workspace_id, user_id, role, joined_at) VALUES (?, ?, 'member', ?)").run(inv.workspace_id, userId, t);
		db.exec('COMMIT');
		return inv.workspace_id;
	} catch (e) {
		if (db.isTransaction) db.exec('ROLLBACK');
		throw e;
	}
}

/** The role of a user in a workspace, or null. @param {number} wsId @param {number} userId @returns {Role | null} */
function roleOf(wsId, userId) {
	const r = /** @type {any} */ (getDb().prepare('SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?').get(wsId, userId));
	return r ? r.role : null;
}

/** Take someone out of a workspace, and off its mail list. @param {number} wsId @param {number} userId */
function dropMember(wsId, userId) {
	const db = getDb();
	db.exec('BEGIN IMMEDIATE');
	try {
		const n = db.prepare("DELETE FROM workspace_members WHERE workspace_id = ? AND user_id = ? AND role != 'owner'").run(wsId, userId).changes;
		db.prepare('DELETE FROM workspace_mail_list WHERE workspace_id = ? AND user_id = ?').run(wsId, userId);
		db.exec('COMMIT');
		return n > 0;
	} catch (e) {
		if (db.isTransaction) db.exec('ROLLBACK');
		throw e;
	}
}

/** Remove someone: the owner removes admins and members, an admin removes members only. @param {Workspace} ws @param {number} memberId */
export function removeMember(ws, memberId) {
	requireManager(ws);
	if (memberId === ws.owner_id) throw new WorkspaceError(400, 'The owner cannot be removed.');
	const role = roleOf(ws.id, memberId);
	if (!role) return false;
	if (role === 'admin' && ws.role !== 'owner') throw new WorkspaceError(403, 'Only the workspace owner can remove an admin.');
	return dropMember(ws.id, memberId);
}

/** Make a member an admin, or an admin a member again (owner only). @param {Workspace} ws @param {number} memberId @param {string} role */
export function setRole(ws, memberId, role) {
	requireOwner(ws);
	if (role !== 'admin' && role !== 'member') throw new WorkspaceError(400, 'A role is admin or member.');
	if (memberId === ws.owner_id) throw new WorkspaceError(400, 'The owner’s role cannot change.');
	return getDb().prepare("UPDATE workspace_members SET role = ? WHERE workspace_id = ? AND user_id = ? AND role != 'owner'").run(role, ws.id, memberId).changes > 0;
}

/** @param {Workspace} ws @param {number} userId */
export function leave(ws, userId) {
	if (ws.role === 'owner') throw new WorkspaceError(400, 'You own this workspace, so you cannot leave it.');
	return dropMember(ws.id, userId);
}

// ---------------------------------------------------------------- mail list
/** Email addresses on the workspace's mail list: who gets the plugin's emails (deadline reminders, the weekly update).
 * Only current members count. @param {number} wsId */
export function mailList(wsId) {
	return /** @type {any[]} */ (
		getDb()
			.prepare(
				`SELECT u.email FROM workspace_mail_list l JOIN workspace_members m ON m.workspace_id = l.workspace_id AND m.user_id = l.user_id
				 JOIN users u ON u.id = l.user_id WHERE l.workspace_id = ? ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, m.joined_at`
			)
			.all(wsId)
	).map((r) => String(r.email));
}

/** Put a member on the mail list or take them off. The owner and admins change anyone; a member only themselves.
 * Only members of this workspace can be on its list. @param {Workspace} ws @param {number} actorId @param {number} targetId @param {boolean} on */
export function setMailList(ws, actorId, targetId, on) {
	if (targetId !== actorId && !canManage(ws)) throw new WorkspaceError(403, 'Only the workspace owner or an admin can change who else gets the emails. You can take yourself off the list.');
	if (!roleOf(ws.id, targetId)) throw new WorkspaceError(404, 'Only members of this workspace can be on its mail list.');
	const db = getDb();
	if (on) db.prepare('INSERT OR IGNORE INTO workspace_mail_list (workspace_id, user_id, added_by, added_at) VALUES (?, ?, ?, ?)').run(ws.id, targetId, actorId, now());
	else db.prepare('DELETE FROM workspace_mail_list WHERE workspace_id = ? AND user_id = ?').run(ws.id, targetId);
	return on;
}

/** Delete every cloud file of the workspace: its knowledge and its UK Company Drive documents. @param {Workspace} ws */
export function deleteWorkspaceData(ws) {
	requireOwner(ws);
	const knowledge = Number(getDb().prepare('DELETE FROM files WHERE workspace_id = ?').run(ws.id).changes);
	return knowledge + deleteAllDrive(ws);
}
