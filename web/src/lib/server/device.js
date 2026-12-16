import crypto from 'node:crypto';
import { getDb, now } from './db.js';
import { createApiToken, randomToken, sha256 } from './auth.js';

export const DEVICE_TTL = 900;
export const POLL_INTERVAL = 5;
const ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ'; // no vowels or look-alikes

export function normCode(/** @type {string} */ c) {
	const s = c.toUpperCase().replace(/[^A-Z]/g, '');
	return s.length === 8 ? `${s.slice(0, 4)}-${s.slice(4)}` : null;
}

/** @param {string} clientName */
export function startDevice(clientName) {
	const db = getDb();
	db.prepare('DELETE FROM device_codes WHERE expires_at < ?').run(now() - 3600);
	const deviceCode = randomToken();
	let userCode = '';
	for (let i = 0; i < 5; i++) {
		const raw = Array.from(crypto.randomBytes(8), (b) => ALPHABET[b % ALPHABET.length]).join('');
		userCode = `${raw.slice(0, 4)}-${raw.slice(4)}`;
		if (!db.prepare('SELECT 1 FROM device_codes WHERE user_code = ?').get(userCode)) break;
	}
	db.prepare('INSERT INTO device_codes (device_code_hash, user_code, client_name, expires_at) VALUES (?, ?, ?, ?)').run(
		sha256(deviceCode),
		userCode,
		clientName.replace(/[^\w .@()\-]/g, '').slice(0, 80) || 'uk-company plugin',
		now() + DEVICE_TTL
	);
	return { deviceCode, userCode };
}

/** @param {string} userCode */
export function pendingByUserCode(userCode) {
	return /** @type {any} */ (getDb().prepare("SELECT * FROM device_codes WHERE user_code = ? AND status = 'pending' AND expires_at > ?").get(userCode, now())) ?? null;
}

/** @param {string} userCode @param {number} userId @param {boolean} approve */
export function decide(userCode, userId, approve) {
	return (
		getDb()
			.prepare("UPDATE device_codes SET status = ?, user_id = ? WHERE user_code = ? AND status = 'pending' AND expires_at > ?")
			.run(approve ? 'approved' : 'denied', userId, userCode, now()).changes > 0
	);
}

/** RFC 8628 style token polling. Returns { token } or { error }. @param {string} deviceCode */
export function pollDevice(deviceCode) {
	const db = getDb();
	const h = sha256(deviceCode);
	const row = /** @type {any} */ (db.prepare('SELECT * FROM device_codes WHERE device_code_hash = ?').get(h));
	if (!row) return { error: 'invalid_grant' };
	const t = now();
	if (row.expires_at <= t) return { error: 'expired_token' };
	if (row.status === 'denied') return { error: 'access_denied' };
	if (row.status === 'used') return { error: 'invalid_grant' };
	if (row.status === 'pending') {
		const tooFast = row.last_poll_at && t - Number(row.last_poll_at) < POLL_INTERVAL - 1;
		db.prepare('UPDATE device_codes SET last_poll_at = ? WHERE device_code_hash = ?').run(t, h);
		return { error: tooFast ? 'slow_down' : 'authorization_pending' };
	}
	// approved: hand out one token, once
	if (db.prepare("UPDATE device_codes SET status = 'used' WHERE device_code_hash = ? AND status = 'approved'").run(h).changes === 0) {
		return { error: 'invalid_grant' };
	}
	return { token: createApiToken(Number(row.user_id), row.client_name) };
}
