import crypto from 'node:crypto';
import { getDb, now } from './db.js';
import { planById } from '#lib/plans.js';

export const MAX_FILE_BYTES = 2 * 1024 * 1024;
const SEG = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

export function validCompany(/** @type {string} */ c) {
	return /^[a-z0-9][a-z0-9-]{0,63}$/.test(c);
}

/** A relative path of safe segments, no dot-dot, at most 6 levels deep. */
export function validPath(/** @type {string} */ p) {
	const parts = p.split('/');
	return p.length <= 300 && parts.length <= 6 && parts.every((s) => SEG.test(s) && s !== '.' && s !== '..');
}

/** @param {number} wsId */
export function usage(wsId) {
	const db = getDb();
	const r = /** @type {any} */ (db.prepare('SELECT COALESCE(SUM(size),0) AS bytes, COUNT(*) AS files FROM files WHERE workspace_id = ?').get(wsId));
	const companies = /** @type {any[]} */ (db.prepare('SELECT DISTINCT company FROM files WHERE workspace_id = ? ORDER BY company').all(wsId)).map(
		(x) => x.company
	);
	return { bytes: Number(r.bytes), files: Number(r.files), companies };
}

/** @param {number} wsId */
export function listCompanies(wsId) {
	return /** @type {any[]} */ (
		getDb()
			.prepare('SELECT company, COUNT(*) AS files, SUM(size) AS bytes, MAX(updated_at) AS updated_at FROM files WHERE workspace_id = ? GROUP BY company ORDER BY company')
			.all(wsId)
	).map((r) => ({ company: r.company, files: Number(r.files), bytes: Number(r.bytes), updated_at: Number(r.updated_at) }));
}

/** @param {number} wsId @param {string} company */
export function listFiles(wsId, company) {
	return /** @type {any[]} */ (
		getDb()
			.prepare('SELECT path, size, sha256, version, updated_at FROM files WHERE workspace_id = ? AND company = ? ORDER BY path')
			.all(wsId, company)
	).map((r) => ({ path: r.path, size: Number(r.size), sha256: r.sha256, version: Number(r.version), updated_at: Number(r.updated_at) }));
}

/** @param {number} wsId @param {string} company @param {string} path */
export function getFile(wsId, company, path) {
	const r = /** @type {any} */ (
		getDb().prepare('SELECT * FROM files WHERE workspace_id = ? AND company = ? AND path = ?').get(wsId, company, path)
	);
	if (!r) return null;
	return { ...r, size: Number(r.size), version: Number(r.version), content: Buffer.from(r.content) };
}

export class StorageError extends Error {
	/** @param {number} status @param {string} code @param {string} message @param {object} [extra] */
	constructor(status, code, message, extra = {}) {
		super(message);
		this.status = status;
		this.code = code;
		this.extra = extra;
	}
}

/**
 * Create or replace a file in a workspace (owner or member). Limits are the workspace owner's plan. `baseVersion` is the version the client last saw (0 = new file); a mismatch is a
 * conflict, so a newer copy on the server is never silently overwritten. `null` skips the check.
 * @param {{ id: number, plan: string }} ws @param {string} company @param {string} path @param {Buffer} content @param {number | null} baseVersion
 */
export function putFile(ws, company, path, content, baseVersion) {
	const plan = planById(ws.plan);
	if (!plan.cloud) throw new StorageError(402, 'plan_required', 'This workspace is on the Free plan, which keeps knowledge on your computer only. Its owner can choose Starter or Pro to store it in the cloud.');
	if (content.length > MAX_FILE_BYTES) throw new StorageError(413, 'file_too_large', `Files can be at most ${MAX_FILE_BYTES / 1048576} MB.`);
	const db = getDb();
	db.exec('BEGIN IMMEDIATE');
	try {
		const cur = /** @type {any} */ (db.prepare('SELECT size, version, sha256 FROM files WHERE workspace_id = ? AND company = ? AND path = ?').get(ws.id, company, path));
		const curVersion = cur ? Number(cur.version) : 0;
		if (baseVersion !== null && baseVersion !== curVersion) {
			throw new StorageError(409, 'conflict', 'The file changed on the server since you last pulled it.', { version: curVersion, sha256: cur?.sha256 ?? null });
		}
		const sha = crypto.createHash('sha256').update(content).digest('hex');
		if (cur && cur.sha256 === sha) {
			db.exec('COMMIT');
			return { version: curVersion, sha256: sha, unchanged: true };
		}
		const u = usage(ws.id);
		if (!cur && !u.companies.includes(company) && u.companies.length >= plan.companies) {
			throw new StorageError(402, 'company_limit', `This workspace's ${plan.name} plan allows ${plan.companies} ${plan.companies === 1 ? 'company' : 'companies'}.`, { limit: plan.companies });
		}
		const newTotal = u.bytes - (cur ? Number(cur.size) : 0) + content.length;
		if (newTotal > plan.storageBytes) {
			throw new StorageError(402, 'storage_limit', `This would go over the ${plan.name} plan's knowledge limit.`, { limit_bytes: plan.storageBytes, used_bytes: u.bytes });
		}
		const version = curVersion + 1;
		db.prepare(
			`INSERT INTO files (workspace_id, company, path, content, size, sha256, version, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
			 ON CONFLICT (workspace_id, company, path) DO UPDATE SET content = excluded.content, size = excluded.size,
			 sha256 = excluded.sha256, version = excluded.version, updated_at = excluded.updated_at`
		).run(ws.id, company, path, content, content.length, sha, version, now());
		db.exec('COMMIT');
		return { version, sha256: sha, unchanged: false };
	} catch (e) {
		if (db.isTransaction) db.exec('ROLLBACK');
		throw e;
	}
}

/** @param {number} wsId @param {string} company @param {string} path */
export function deleteFile(wsId, company, path) {
	return getDb().prepare('DELETE FROM files WHERE workspace_id = ? AND company = ? AND path = ?').run(wsId, company, path).changes > 0;
}

/** Case-insensitive text search across a workspace's files. @param {number} wsId @param {string} q */
export function search(wsId, q) {
	const needle = q.toLowerCase();
	const rows = /** @type {any[]} */ (getDb().prepare('SELECT company, path, content FROM files WHERE workspace_id = ? ORDER BY company, path').all(wsId));
	const out = [];
	for (const r of rows) {
		const text = Buffer.from(r.content).toString('utf8');
		const i = text.toLowerCase().indexOf(needle);
		const inPath = r.path.toLowerCase().includes(needle);
		if (i < 0 && !inPath) continue;
		const start = Math.max(0, i - 80);
		out.push({ company: r.company, path: r.path, snippet: i >= 0 ? (start ? '…' : '') + text.slice(start, i + needle.length + 120).replace(/\s+/g, ' ') : '' });
		if (out.length >= 50) break;
	}
	return out;
}
