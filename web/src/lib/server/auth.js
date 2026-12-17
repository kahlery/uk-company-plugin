import crypto from 'node:crypto';
import { ensurePersonalWorkspaces, getDb, now } from './db.js';
import { effectivePlanId } from '#lib/plans.js';

export const SESSION_COOKIE = 'ukco_session';
const SESSION_DAYS = 30;

export const sha256 = (/** @type {string | Buffer} */ s) => crypto.createHash('sha256').update(s).digest('hex');
export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');

// ---------------------------------------------------------------- passwords (scrypt)
/** @param {string} password */
export function hashPassword(password) {
	const salt = crypto.randomBytes(16);
	const key = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
	return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

/** @param {string} password @param {string} stored */
export function verifyPassword(password, stored) {
	const [alg, salt, key] = stored.split('$');
	if (alg !== 'scrypt' || !salt || !key) return false;
	const want = Buffer.from(key, 'base64');
	const got = crypto.scryptSync(password, Buffer.from(salt, 'base64'), want.length, { N: 16384, r: 8, p: 1 });
	return crypto.timingSafeEqual(want, got);
}

// A fixed hash so that an unknown email costs the same time as a wrong password.
const DUMMY_HASH = hashPassword(randomToken());

/** @param {string} email @param {string} password */
export function checkCredentials(email, password) {
	const user = /** @type {any} */ (getDb().prepare('SELECT * FROM users WHERE email = ?').get(email));
	const ok = verifyPassword(password, user?.password_hash ?? DUMMY_HASH);
	return ok && user ? user : null;
}

/** @param {string} email @param {string} password */
export function createUser(email, password) {
	const db = getDb();
	const r = db.prepare('INSERT INTO users (email, password_hash, created_at) VALUES (?, ?, ?)').run(email, hashPassword(password), now());
	ensurePersonalWorkspaces(db);
	return Number(r.lastInsertRowid);
}

export function validEmail(/** @type {string} */ e) {
	return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
}

/** A user row as the rest of the site sees it: `plan` is the effective plan (an administrator's override wins),
 * `paid_plan` the one paid for with Stripe. @param {any} row */
export function withEffectivePlan(row) {
	if (!row) return row;
	return { ...row, paid_plan: row.plan, plan: effectivePlanId(row.plan_override, row.plan), is_admin: Number(row.is_admin) === 1 };
}

// ---------------------------------------------------------------- web sessions
/** @param {number} userId */
export function createSession(userId) {
	const id = randomToken();
	const expires = now() + SESSION_DAYS * 86400;
	getDb().prepare('INSERT INTO sessions (id_hash, user_id, expires_at) VALUES (?, ?, ?)').run(sha256(id), userId, expires);
	return { id, expires };
}

/** @param {string | undefined} id */
export function userFromSession(id) {
	if (!id) return null;
	const db = getDb();
	const row = /** @type {any} */ (
		db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id_hash = ? AND s.expires_at > ?').get(sha256(id), now())
	);
	return row ? withEffectivePlan(row) : null;
}

/** @param {string | undefined} id */
export function deleteSession(id) {
	if (id) getDb().prepare('DELETE FROM sessions WHERE id_hash = ?').run(sha256(id));
}

/** @param {import('@sveltejs/kit').Cookies} cookies @param {number} userId @param {boolean} secure */
export function startSession(cookies, userId, secure) {
	const s = createSession(userId);
	cookies.set(SESSION_COOKIE, s.id, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure,
		expires: new Date(s.expires * 1000)
	});
}

// ---------------------------------------------------------------- plugin API tokens
/** @param {number} userId @param {string} name */
export function createApiToken(userId, name) {
	const token = 'ukco_' + randomToken();
	getDb()
		.prepare('INSERT INTO api_tokens (token_hash, user_id, name, created_at) VALUES (?, ?, ?, ?)')
		.run(sha256(token), userId, name.slice(0, 100), now());
	return token;
}

/** @param {Request} request */
export function userFromBearer(request) {
	const m = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') ?? '');
	if (!m) return null;
	const db = getDb();
	const h = sha256(m[1]);
	const row = /** @type {any} */ (
		db.prepare('SELECT u.*, t.id AS token_id FROM api_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = ?').get(h)
	);
	if (!row) return null;
	db.prepare('UPDATE api_tokens SET last_used_at = ? WHERE id = ?').run(now(), row.token_id);
	return withEffectivePlan(row);
}

// ---------------------------------------------------------------- simple in-memory rate limit
/** @type {Map<string, number[]>} */
const hits = new Map();
/** true if `key` made more than `max` calls in the last `windowSec` seconds */
export function rateLimited(key, max, windowSec) {
	const t = Date.now();
	const arr = (hits.get(key) ?? []).filter((x) => t - x < windowSec * 1000);
	arr.push(t);
	hits.set(key, arr);
	if (hits.size > 10000) hits.clear();
	return arr.length > max;
}
