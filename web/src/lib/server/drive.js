// UK Company Drive: a workspace's documents (letters from HMRC and Companies House, receipts, invoices, statements,
// signed accounts). Each document is a file on disk at DRIVE_DIR/<workspace id>/<random id>; the name a person gave
// it lives only in SQLite and is never used as a path. Every function takes the workspace the caller is a member of
// (see workspace.js), and every query is scoped by its id. Limits come from the workspace's plan (plans.js).
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { getDb, now } from './db.js';
import { listCompanies, validCompany } from './storage.js';
import { DRIVE_MAX_FILE_BYTES, formatBytes, planById } from '#lib/plans.js';

/** The folder for documents that belong to no particular company. */
export const GENERAL = 'general';
/** Folders suggested inside every company folder. */
export const SUGGESTED = ['Companies House', 'HMRC', 'Bank', 'Receipts', 'Invoices', 'Accounts', 'Payroll', 'Contracts'];
/** Folder levels below a company folder. */
export const MAX_DEPTH = 5;
// 128 random bits, URL-safe; never starting with - or _ (an id is also a command-line argument of `ukco drive`).
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{21}$/;

export class DriveError extends Error {
	/** @param {number} status @param {string} code @param {string} message @param {object} [extra] */
	constructor(status, code, message, extra = {}) {
		super(message);
		this.status = status;
		this.code = code;
		this.extra = extra;
	}
}

/** @typedef {import('./workspace.js').Workspace} Workspace */

// ------------------------------------------------------------------------------------------------ disk

export function driveRoot() {
	if (process.env.DRIVE_DIR) return path.resolve(process.env.DRIVE_DIR);
	return path.join(path.dirname(path.resolve(process.env.DATABASE_PATH || 'data/ukcompany.sqlite')), 'drive');
}

/** @param {number} wsId */
function wsDir(wsId) {
	if (!Number.isSafeInteger(wsId) || wsId <= 0) throw new Error('bad workspace id');
	return path.join(driveRoot(), String(wsId));
}

/** @param {number} wsId @param {string} id */
function blobPath(wsId, id) {
	if (!ID_RE.test(id)) throw new Error('bad drive id');
	return path.join(wsDir(wsId), id);
}

function newId() {
	for (;;) {
		const id = crypto.randomBytes(16).toString('base64url');
		if (ID_RE.test(id)) return id;
	}
}

/** Removes uploads that never finished (a crash or restart mid-upload). Called once at start. */
export function cleanupPartialUploads() {
	const root = driveRoot();
	const cutoff = Date.now() - 3600_000;
	try {
		for (const d of fs.readdirSync(root)) {
			if (!/^\d+$/.test(d)) continue;
			for (const f of fs.readdirSync(path.join(root, d))) {
				const p = path.join(root, d, f);
				if (f.startsWith('.up-') && fs.statSync(p).mtimeMs < cutoff) fs.rmSync(p, { force: true });
			}
		}
	} catch {
		// no drive directory yet
	}
}

// ------------------------------------------------------------------------------------------------ names

const CONTROL = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;

/** A document name as a person sees it: no slashes, control or direction-override characters, at most 180
 * characters. Returns null if nothing usable is left. @param {unknown} raw */
export function cleanName(raw, max = 180) {
	const s = String(raw ?? '')
		.normalize('NFC')
		.replace(CONTROL, '')
		.replace(/[\\/]/g, '-')
		.replace(/\s+/g, ' ')
		.trim();
	if (!s || s === '.' || s === '..' || s.length > max) return null;
	return s;
}

/** A folder path below a company folder ('' = the company folder itself), or null if a part is not allowed.
 * @param {unknown} raw */
export function cleanFolder(raw) {
	const parts = String(raw ?? '').split('/').filter((p) => p.trim() !== '');
	if (parts.length > MAX_DEPTH) return null;
	const out = [];
	for (const p of parts) {
		const c = cleanName(p, 80);
		if (!c) return null;
		out.push(c);
	}
	return out.join('/');
}

/** "acme-ltd/HMRC/2025" -> { company: 'acme-ltd', folder: 'HMRC/2025' }; null if malformed. @param {unknown} raw */
export function parseLocation(raw) {
	const s = String(raw ?? '').replace(/^\/+|\/+$/g, '');
	if (!s) return null;
	const [first, ...rest] = s.split('/');
	const company = first.trim().toLowerCase();
	if (company !== GENERAL && !validCompany(company)) return null;
	const folder = cleanFolder(rest.join('/'));
	return folder === null ? null : { company, folder };
}

// ------------------------------------------------------------------------------------------------ types

/** @type {Record<string, string>} */
const EXT = {
	pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
	heic: 'image/heic', tif: 'image/tiff', tiff: 'image/tiff', bmp: 'image/bmp', svg: 'image/svg+xml',
	csv: 'text/csv', txt: 'text/plain', md: 'text/markdown', json: 'application/json', xml: 'application/xml',
	html: 'text/html', htm: 'text/html', eml: 'message/rfc822', msg: 'application/vnd.ms-outlook', rtf: 'application/rtf',
	doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
	xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
	ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
	odt: 'application/vnd.oasis.opendocument.text', ods: 'application/vnd.oasis.opendocument.spreadsheet',
	pages: 'application/vnd.apple.pages', numbers: 'application/vnd.apple.numbers', zip: 'application/zip',
	ofx: 'application/x-ofx', qif: 'application/qif', ixbrl: 'application/xhtml+xml', xhtml: 'application/xhtml+xml'
};

/** First bytes a file must start with before it is trusted (and shown in the browser) as that type.
 * @type {Record<string, (h: Buffer) => boolean>} */
const MAGIC = {
	'application/pdf': (h) => h.subarray(0, 5).toString('latin1') === '%PDF-',
	'image/png': (h) => h.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
	'image/jpeg': (h) => h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff,
	'image/gif': (h) => /^GIF8[79]a$/.test(h.subarray(0, 6).toString('latin1')),
	'image/webp': (h) => h.subarray(0, 4).toString('latin1') === 'RIFF' && h.subarray(8, 12).toString('latin1') === 'WEBP'
};

/** Types shown in the browser (preview); every other type is always a download. SVG and HTML are never inline. */
export const INLINE_TYPES = new Set(Object.keys(MAGIC));
/** Types a browser could run as a page: served as plain bytes. */
const ACTIVE_TYPES = new Set(['text/html', 'image/svg+xml', 'application/xhtml+xml', 'application/xml', 'text/xml', 'application/json', 'text/markdown']);

/** @param {string} name @param {Buffer} head */
export function detectMime(name, head) {
	const ext = (name.match(/\.([A-Za-z0-9]{1,8})$/)?.[1] ?? '').toLowerCase();
	const mime = EXT[ext] ?? 'application/octet-stream';
	if (MAGIC[mime] && !MAGIC[mime](head)) return 'application/octet-stream';
	return mime;
}

/** pdf | image | sheet | doc | text | mail | archive | other, for the icon. @param {string} mime @param {string} name */
export function kindOf(mime, name) {
	if (mime === 'application/pdf') return 'pdf';
	if (mime.startsWith('image/')) return 'image';
	if (/sheet|excel|csv|numbers|ofx|qif/.test(mime)) return 'sheet';
	if (/word|opendocument\.text|pages|rtf/.test(mime)) return 'doc';
	if (mime === 'message/rfc822' || /outlook/.test(mime)) return 'mail';
	if (mime.startsWith('text/')) return 'text';
	if (mime === 'application/zip') return 'archive';
	return /\.(pdf)$/i.test(name) ? 'pdf' : 'other';
}

// ------------------------------------------------------------------------------------------------ reading

/** @param {any} r */
const shapeFile = (r) => ({
	id: r.id,
	company: r.company,
	folder: r.folder,
	name: r.name,
	size: Number(r.size),
	mime: r.mime,
	kind: kindOf(r.mime, r.name),
	preview: INLINE_TYPES.has(r.mime),
	sha256: r.sha256,
	uploaded_by: r.uploaded_by_email ?? null,
	created_at: Number(r.created_at),
	updated_at: Number(r.updated_at)
});

const FILE_SELECT = 'SELECT f.*, u.email AS uploaded_by_email FROM drive_files f LEFT JOIN users u ON u.id = f.uploaded_by';

/** @param {number} wsId */
export function driveUsage(wsId) {
	const r = /** @type {any} */ (getDb().prepare('SELECT COALESCE(SUM(size), 0) AS bytes, COUNT(*) AS files FROM drive_files WHERE workspace_id = ?').get(wsId));
	return { bytes: Number(r.bytes), files: Number(r.files) };
}

/** What the workspace's plan allows and what it uses. Over the limit (after a downgrade), documents stay readable,
 * downloadable and deletable; only uploads are refused. @param {Workspace} ws */
export function driveStatus(ws) {
	const plan = planById(ws.plan);
	const u = driveUsage(ws.id);
	return {
		included: plan.driveBytes > 0,
		limit: plan.driveBytes,
		used: u.bytes,
		files: u.files,
		over: u.bytes > plan.driveBytes,
		canUpload: plan.driveBytes > 0 && u.bytes < plan.driveBytes,
		maxFile: DRIVE_MAX_FILE_BYTES
	};
}

/** Company folders: the workspace's companies (from its knowledge) and any company folder in the Drive, without
 * General. @param {number} wsId */
export function driveCompanies(wsId) {
	const set = new Set(listCompanies(wsId).map((c) => c.company));
	const rows = /** @type {any[]} */ (
		getDb().prepare('SELECT DISTINCT company FROM drive_files WHERE workspace_id = ? UNION SELECT DISTINCT company FROM drive_folders WHERE workspace_id = ?').all(wsId, wsId)
	);
	for (const r of rows) set.add(r.company);
	set.delete(GENERAL);
	return [...set].sort();
}

/** Each top folder (General first, then companies) with its file count, size and last change. @param {number} wsId */
export function topFolders(wsId) {
	const stats = new Map(
		/** @type {any[]} */ (
			getDb().prepare('SELECT company, COUNT(*) AS files, SUM(size) AS bytes, MAX(updated_at) AS updated_at FROM drive_files WHERE workspace_id = ? GROUP BY company').all(wsId)
		).map((r) => [r.company, { files: Number(r.files), bytes: Number(r.bytes), updated_at: Number(r.updated_at) }])
	);
	return [GENERAL, ...driveCompanies(wsId)].map((company) => ({ company, ...(stats.get(company) ?? { files: 0, bytes: 0, updated_at: 0 }) }));
}

/** @param {number} wsId @param {string} company */
function folderPaths(wsId, company) {
	return /** @type {any[]} */ (getDb().prepare('SELECT path FROM drive_folders WHERE workspace_id = ? AND company = ?').all(wsId, company)).map((r) => String(r.path));
}

const lower = (/** @type {string} */ s) => s.toLowerCase();
/** @param {string} p @param {string} prefix */
const within = (p, prefix) => lower(p) === lower(prefix) || lower(p).startsWith(lower(prefix) + '/');

/** Does the folder exist? The company folder itself ('' ) exists for General and every company folder.
 * @param {number} wsId @param {string} company @param {string} folder */
export function folderExists(wsId, company, folder) {
	if (company !== GENERAL && !driveCompanies(wsId).includes(company)) return false;
	return folder === '' || folderPaths(wsId, company).some((p) => lower(p) === lower(folder));
}

/** The folders and documents directly inside a folder. @param {number} wsId @param {string} company @param {string} folder */
export function listFolder(wsId, company, folder) {
	const db = getDb();
	const depth = folder ? folder.split('/').length : 0;
	const all = /** @type {any[]} */ (db.prepare('SELECT folder, size, updated_at FROM drive_files WHERE workspace_id = ? AND company = ?').all(wsId, company));
	const folders = folderPaths(wsId, company)
		.filter((p) => p.split('/').length === depth + 1 && (!folder || lower(p).startsWith(lower(folder) + '/')))
		.map((p) => {
			const inside = all.filter((f) => within(f.folder, p));
			return {
				name: p.split('/').pop() ?? p,
				path: p,
				files: inside.length,
				bytes: inside.reduce((n, f) => n + Number(f.size), 0),
				updated_at: inside.reduce((n, f) => Math.max(n, Number(f.updated_at)), 0)
			};
		})
		.sort((a, b) => a.name.localeCompare(b.name, 'en-GB'));
	const files = /** @type {any[]} */ (db.prepare(`${FILE_SELECT} WHERE f.workspace_id = ? AND f.company = ? AND f.folder = ? ORDER BY f.name`).all(wsId, company, folder)).map(shapeFile);
	return { folders, files };
}

/** Every folder of the workspace, for "Move to". @param {number} wsId */
export function allFolders(wsId) {
	const out = [];
	for (const company of [GENERAL, ...driveCompanies(wsId)]) {
		out.push({ company, path: '' });
		for (const p of folderPaths(wsId, company).sort((a, b) => a.localeCompare(b, 'en-GB'))) out.push({ company, path: p });
	}
	return out;
}

/** @param {number} wsId @param {number} [limit] */
export function recentFiles(wsId, limit = 8) {
	return /** @type {any[]} */ (getDb().prepare(`${FILE_SELECT} WHERE f.workspace_id = ? ORDER BY f.updated_at DESC, f.rowid DESC LIMIT ?`).all(wsId, limit)).map(shapeFile);
}

/** Documents whose name (or folder) contains the text. @param {number} wsId @param {string} q */
export function searchDrive(wsId, q) {
	const like = `%${q.replace(/[\\%_]/g, (c) => '\\' + c)}%`;
	return /** @type {any[]} */ (
		getDb().prepare(`${FILE_SELECT} WHERE f.workspace_id = ? AND (f.name LIKE ? ESCAPE '\\' OR f.folder LIKE ? ESCAPE '\\') ORDER BY f.updated_at DESC LIMIT 200`).all(wsId, like, like)
	).map(shapeFile);
}

/** A document of this workspace, or null. @param {number} wsId @param {string} id */
export function getDriveFile(wsId, id) {
	if (typeof id !== 'string' || !ID_RE.test(id)) return null;
	const r = getDb().prepare(`${FILE_SELECT} WHERE f.workspace_id = ? AND f.id = ?`).get(wsId, id);
	return r ? shapeFile(r) : null;
}

// ------------------------------------------------------------------------------------------------ checks

/** @param {Workspace} ws */
function requireOwner(ws, what = 'delete documents') {
	if (ws.role !== 'owner') throw new DriveError(403, 'owner_only', `Only the workspace owner can ${what}.`);
}

/** The company folder must exist already, or fit in the plan's company limit. @param {Workspace} ws @param {string} company */
function checkCompany(ws, company) {
	if (company === GENERAL) return;
	if (!validCompany(company)) throw new DriveError(400, 'bad_company', 'Company folders use the company’s slug: a-z, 0-9 and -.');
	const list = driveCompanies(ws.id);
	if (list.includes(company)) return;
	const plan = planById(ws.plan);
	if (list.length >= plan.companies) {
		throw new DriveError(402, 'company_limit', `This workspace’s ${plan.name} plan allows ${plan.companies} ${plan.companies === 1 ? 'company' : 'companies'}. Use the General folder${list.length ? ` or ${list.join(', ')}` : ''}.`, { limit: plan.companies });
	}
}

/** The upload refusal for a plan without Drive or a full Drive. @param {Workspace} ws @param {number} used @param {number} adding */
function quotaError(ws, used, adding) {
	const plan = planById(ws.plan);
	if (!plan.driveBytes) {
		return new DriveError(402, 'drive_plan_required', 'UK Company Drive is part of the Starter and Pro plans. Documents already in the Drive stay readable; the workspace owner can choose a plan to upload more.');
	}
	if (used >= plan.driveBytes) {
		return new DriveError(402, 'drive_full', `The Drive is full: it holds ${formatBytes(used)} and the ${plan.name} plan includes ${formatBytes(plan.driveBytes)}. Delete documents or choose a bigger plan to upload more.`, { limit_bytes: plan.driveBytes, used_bytes: used });
	}
	return new DriveError(402, 'drive_storage_limit', `Not enough space: this document is ${formatBytes(adding)} and the Drive has ${formatBytes(plan.driveBytes - used)} left of ${formatBytes(plan.driveBytes)} on the ${plan.name} plan.`, { limit_bytes: plan.driveBytes, used_bytes: used });
}

const tooBig = () => new DriveError(413, 'file_too_large', `Documents can be at most ${formatBytes(DRIVE_MAX_FILE_BYTES)} each.`, { limit_bytes: DRIVE_MAX_FILE_BYTES });

/** Use the stored spelling of existing folders (folder names are case-insensitive) and create the missing ones.
 * @param {import('node:sqlite').DatabaseSync} db @param {number} wsId @param {string} company @param {string} folder */
function ensureFolder(db, wsId, company, folder) {
	if (!folder) return '';
	const parts = folder.split('/');
	let cur = '';
	for (const part of parts) {
		const want = cur ? `${cur}/${part}` : part;
		const r = /** @type {any} */ (db.prepare('SELECT path FROM drive_folders WHERE workspace_id = ? AND company = ? AND path = ?').get(wsId, company, want));
		if (r) cur = String(r.path);
		else {
			db.prepare('INSERT INTO drive_folders (workspace_id, company, path, created_at) VALUES (?, ?, ?, ?)').run(wsId, company, want, now());
			cur = want;
		}
	}
	return cur;
}

/** "Letter.pdf" -> "Letter (2).pdf" if the name is taken in that folder. */
function freeName(/** @type {import('node:sqlite').DatabaseSync} */ db, /** @type {number} */ wsId, /** @type {string} */ company, /** @type {string} */ folder, /** @type {string} */ name) {
	const taken = db.prepare('SELECT 1 FROM drive_files WHERE workspace_id = ? AND company = ? AND folder = ? AND name = ?');
	if (!taken.get(wsId, company, folder, name)) return name;
	const m = name.match(/^(.*?)(\.[A-Za-z0-9]{1,8})?$/);
	const base = m?.[1] || name;
	const ext = m?.[2] ?? '';
	for (let i = 2; i < 1000; i++) {
		const n = `${base} (${i})${ext}`;
		if (!taken.get(wsId, company, folder, n)) return n;
	}
	throw new DriveError(409, 'name_taken', 'Too many documents with that name in this folder.');
}

/** @template T @param {() => T} fn @returns {T} */
function tx(fn) {
	const db = getDb();
	db.exec('BEGIN IMMEDIATE');
	try {
		const r = fn();
		db.exec('COMMIT');
		return r;
	} catch (e) {
		if (db.isTransaction) db.exec('ROLLBACK');
		throw e;
	}
}

// ------------------------------------------------------------------------------------------------ upload

/**
 * Store a document from a stream, without holding it in memory. The size limit and the plan's storage are checked
 * before reading (from the declared length) and again while the bytes arrive, so an upload stops as soon as it goes
 * over. Owners and members may upload. A name already in the folder gets " (2)"; `replace` (owner only) overwrites it.
 * @param {Workspace} ws @param {number} userId
 * @param {{ company: string, folder: string, name: unknown, replace?: boolean }} dest
 * @param {AsyncIterable<Uint8Array> | null} body @param {number | null} declared
 */
export async function upload(ws, userId, dest, body, declared) {
	const plan = planById(ws.plan);
	const name = cleanName(dest.name);
	if (!name) throw new DriveError(400, 'bad_name', 'Give the document a name (at most 180 characters, no slashes).');
	const folder = cleanFolder(dest.folder);
	if (folder === null) throw new DriveError(400, 'bad_folder', `Folder names can be at most 80 characters each, ${MAX_DEPTH} levels deep.`);
	const company = String(dest.company).toLowerCase();
	if (dest.replace) requireOwner(ws, 'replace documents');
	const used = driveUsage(ws.id).bytes;
	if (!plan.driveBytes || used >= plan.driveBytes) throw quotaError(ws, used, declared ?? 0);
	if (declared !== null && declared > DRIVE_MAX_FILE_BYTES) throw tooBig();
	if (declared !== null && used + declared > plan.driveBytes) throw quotaError(ws, used, declared);
	checkCompany(ws, company);

	const dir = wsDir(ws.id);
	await fsp.mkdir(dir, { recursive: true, mode: 0o750 });
	const tmp = path.join(dir, `.up-${crypto.randomBytes(9).toString('hex')}`);
	const fh = await fsp.open(tmp, 'wx', 0o640);
	const hash = crypto.createHash('sha256');
	let size = 0;
	let head = Buffer.alloc(0);
	/** @type {DriveError | null} */
	let refused = null;
	try {
		for await (const chunk of body ?? []) {
			// Once over a limit, the rest is read and thrown away (BODY_SIZE_LIMIT caps it) so that the client gets
			// the error as a response instead of a reset connection.
			if (refused) continue;
			const buf = Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
			size += buf.length;
			if (size > DRIVE_MAX_FILE_BYTES) refused = tooBig();
			else if (used + size > plan.driveBytes) refused = quotaError(ws, used, size);
			if (refused) {
				await fh.truncate(0);
				continue;
			}
			if (head.length < 16) head = Buffer.concat([head, buf.subarray(0, 16 - head.length)]);
			hash.update(buf);
			await fh.write(buf);
		}
		if (refused) throw refused;
		await fh.close();
	} catch (e) {
		await fh.close().catch(() => {});
		await fsp.rm(tmp, { force: true });
		if (refused) throw refused;
		if (e instanceof DriveError) throw e;
		const err = /** @type {any} */ (e);
		if (err?.status === 413) throw tooBig();
		if (err?.code === 'ENOSPC') throw new DriveError(507, 'server_full', 'The server is out of space. Please try again later.');
		throw new DriveError(400, 'upload_incomplete', 'The upload did not finish. Please try again.');
	}
	const mime = detectMime(name, head);
	const sha = hash.digest('hex');
	try {
		return tx(() => {
			const db = getDb();
			const where = ensureFolder(db, ws.id, company, folder);
			const existing = /** @type {any} */ (db.prepare('SELECT id, size FROM drive_files WHERE workspace_id = ? AND company = ? AND folder = ? AND name = ?').get(ws.id, company, where, name));
			const replacing = Boolean(existing && dest.replace);
			const usedNow = driveUsage(ws.id).bytes - (replacing ? Number(existing.size) : 0);
			if (usedNow + size > plan.driveBytes) throw quotaError(ws, usedNow, size);
			const t = now();
			let id;
			if (replacing) {
				id = String(existing.id);
				db.prepare('UPDATE drive_files SET size = ?, mime = ?, sha256 = ?, uploaded_by = ?, updated_at = ? WHERE id = ? AND workspace_id = ?').run(size, mime, sha, userId, t, id, ws.id);
			} else {
				id = newId();
				db.prepare('INSERT INTO drive_files (id, workspace_id, company, folder, name, size, mime, sha256, uploaded_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
					id, ws.id, company, where, freeName(db, ws.id, company, where, name), size, mime, sha, userId, t, t
				);
			}
			fs.renameSync(tmp, blobPath(ws.id, id));
			return /** @type {NonNullable<ReturnType<typeof getDriveFile>>} */ (getDriveFile(ws.id, id));
		});
	} catch (e) {
		await fsp.rm(tmp, { force: true });
		throw e;
	}
}

// ------------------------------------------------------------------------------------------------ changes

/** @param {Workspace} ws @param {string} id */
function mustGet(ws, id) {
	const f = getDriveFile(ws.id, id);
	if (!f) throw new DriveError(404, 'not_found', 'That document is not in this workspace’s Drive.');
	return f;
}

/** Rename a document (owners and members). @param {Workspace} ws @param {string} id @param {unknown} newName */
export function renameFile(ws, id, newName) {
	const name = cleanName(newName);
	if (!name) throw new DriveError(400, 'bad_name', 'Give the document a name (at most 180 characters, no slashes).');
	return tx(() => {
		const f = mustGet(ws, id);
		if (f.name === name) return f;
		const clash = /** @type {any} */ (getDb().prepare('SELECT id FROM drive_files WHERE workspace_id = ? AND company = ? AND folder = ? AND name = ?').get(ws.id, f.company, f.folder, name));
		if (clash && clash.id !== id) throw new DriveError(409, 'name_taken', `There is already a document called “${name}” in this folder.`);
		getDb().prepare('UPDATE drive_files SET name = ?, updated_at = ? WHERE id = ? AND workspace_id = ?').run(name, now(), id, ws.id);
		return /** @type {NonNullable<ReturnType<typeof getDriveFile>>} */ (getDriveFile(ws.id, id));
	});
}

/** Move a document to another folder, possibly of another company (owners and members).
 * @param {Workspace} ws @param {string} id @param {string} company @param {string} folder */
export function moveFile(ws, id, company, folder) {
	const to = cleanFolder(folder);
	if (to === null) throw new DriveError(400, 'bad_folder', 'That folder name is not allowed.');
	checkCompany(ws, company);
	return tx(() => {
		const db = getDb();
		const f = mustGet(ws, id);
		const where = ensureFolder(db, ws.id, company, to);
		if (f.company === company && lower(f.folder) === lower(where)) return f;
		const clash = db.prepare('SELECT 1 FROM drive_files WHERE workspace_id = ? AND company = ? AND folder = ? AND name = ?').get(ws.id, company, where, f.name);
		if (clash) throw new DriveError(409, 'name_taken', `There is already a document called “${f.name}” in that folder. Rename one of them first.`);
		db.prepare('UPDATE drive_files SET company = ?, folder = ?, updated_at = ? WHERE id = ? AND workspace_id = ?').run(company, where, now(), id, ws.id);
		return /** @type {NonNullable<ReturnType<typeof getDriveFile>>} */ (getDriveFile(ws.id, id));
	});
}

/** Delete a document (owner only). @param {Workspace} ws @param {string} id */
export function deleteFile(ws, id) {
	requireOwner(ws);
	const f = tx(() => {
		const f = mustGet(ws, id);
		getDb().prepare('DELETE FROM drive_files WHERE id = ? AND workspace_id = ?').run(id, ws.id);
		return f;
	});
	fs.rmSync(blobPath(ws.id, f.id), { force: true });
	return f;
}

/** Create a folder (and its parents). @param {Workspace} ws @param {string} company @param {unknown} folder */
export function createFolder(ws, company, folder) {
	const f = cleanFolder(folder);
	if (!f) throw new DriveError(400, 'bad_folder', `Folder names can be at most 80 characters each (no slashes), ${MAX_DEPTH} levels deep.`);
	checkCompany(ws, company);
	return tx(() => ensureFolder(getDb(), ws.id, company, f));
}

/** Move a folder and everything in it: to a new name (rename) or into another folder or company.
 * @param {Workspace} ws @param {string} company @param {string} folder @param {string} toCompany @param {string} toPath */
export function moveFolder(ws, company, folder, toCompany, toPath) {
	const target = cleanFolder(toPath);
	if (!folder) throw new DriveError(400, 'bad_folder', 'Company folders cannot be renamed or moved.');
	if (!target) throw new DriveError(400, 'bad_folder', `Folder names can be at most 80 characters each (no slashes), ${MAX_DEPTH} levels deep.`);
	checkCompany(ws, toCompany);
	return tx(() => {
		const db = getDb();
		const paths = folderPaths(ws.id, company);
		const src = paths.find((p) => lower(p) === lower(folder));
		if (!src) throw new DriveError(404, 'not_found', 'That folder does not exist.');
		if (toCompany === company && lower(target) === lower(src)) {
			if (target === src) return src; // nothing to do
		} else if (toCompany === company && within(target, src)) {
			throw new DriveError(400, 'bad_folder', 'A folder cannot be moved into itself.');
		} else if (folderPaths(ws.id, toCompany).some((p) => lower(p) === lower(target))) {
			throw new DriveError(409, 'name_taken', 'A folder with that name is already there.');
		}
		const sub = paths.filter((p) => within(p, src));
		const deepest = Math.max(...sub.map((p) => p.split('/').length - src.split('/').length));
		if (target.split('/').length + deepest > MAX_DEPTH) throw new DriveError(400, 'too_deep', `Folders can be at most ${MAX_DEPTH} levels deep.`);
		const parent = target.includes('/') ? target.slice(0, target.lastIndexOf('/')) : '';
		const base = parent ? `${ensureFolder(db, ws.id, toCompany, parent)}/${target.split('/').pop()}` : target;
		const re = (/** @type {string} */ p) => base + p.slice(src.length);
		const t = now();
		for (const p of sub) {
			db.prepare('DELETE FROM drive_folders WHERE workspace_id = ? AND company = ? AND path = ?').run(ws.id, company, p);
			db.prepare('INSERT OR IGNORE INTO drive_folders (workspace_id, company, path, created_at) VALUES (?, ?, ?, ?)').run(ws.id, toCompany, re(p), t);
		}
		const files = /** @type {any[]} */ (db.prepare('SELECT id, folder FROM drive_files WHERE workspace_id = ? AND company = ?').all(ws.id, company)).filter((f) => within(f.folder, src));
		for (const f of files) db.prepare('UPDATE drive_files SET company = ?, folder = ? WHERE id = ? AND workspace_id = ?').run(toCompany, re(f.folder), f.id, ws.id);
		return base;
	});
}

/** Delete a folder and every document in it (owner only). @param {Workspace} ws @param {string} company @param {string} folder */
export function deleteFolder(ws, company, folder) {
	requireOwner(ws, 'delete folders');
	if (!folder) throw new DriveError(400, 'bad_folder', 'Company folders cannot be deleted. Delete the documents in them instead.');
	const ids = tx(() => {
		const db = getDb();
		const src = folderPaths(ws.id, company).find((p) => lower(p) === lower(folder));
		if (!src) throw new DriveError(404, 'not_found', 'That folder does not exist.');
		const files = /** @type {any[]} */ (db.prepare('SELECT id, folder FROM drive_files WHERE workspace_id = ? AND company = ?').all(ws.id, company)).filter((f) => within(f.folder, src));
		for (const f of files) db.prepare('DELETE FROM drive_files WHERE id = ? AND workspace_id = ?').run(f.id, ws.id);
		for (const p of folderPaths(ws.id, company).filter((p) => within(p, src))) db.prepare('DELETE FROM drive_folders WHERE workspace_id = ? AND company = ? AND path = ?').run(ws.id, company, p);
		return files.map((f) => String(f.id));
	});
	for (const id of ids) fs.rmSync(blobPath(ws.id, id), { force: true });
	return ids.length;
}

/** Delete every document and folder of the workspace's Drive (owner only; part of "delete this workspace's data").
 * @param {Workspace} ws */
export function deleteAllDrive(ws) {
	requireOwner(ws, 'delete the Drive');
	const n = tx(() => {
		const db = getDb();
		db.prepare('DELETE FROM drive_folders WHERE workspace_id = ?').run(ws.id);
		return Number(db.prepare('DELETE FROM drive_files WHERE workspace_id = ?').run(ws.id).changes);
	});
	fs.rmSync(wsDir(ws.id), { recursive: true, force: true });
	return n;
}

// ------------------------------------------------------------------------------------------------ download

/** Content-Disposition with an ASCII fallback and the exact name in RFC 5987 form. @param {'inline' | 'attachment'} type @param {string} name */
export function contentDisposition(type, name) {
	const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\%]/g, '_');
	const star = encodeURIComponent(name).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
	return `${type}; filename="${ascii}"; filename*=UTF-8''${star}`;
}

/**
 * The document as a response. Only PDF and the common image types (checked by their first bytes at upload) are shown
 * inline, and only when asked; everything else, including SVG and HTML, is a download. Every response is sandboxed
 * and never sniffed.
 * @param {number} wsId @param {NonNullable<ReturnType<typeof getDriveFile>>} f @param {{ inline?: boolean }} [opts]
 */
export function fileResponse(wsId, f, { inline = false } = {}) {
	const p = blobPath(wsId, f.id);
	let stat;
	try {
		stat = fs.statSync(p);
	} catch {
		return new Response('This document’s data is missing on the server.', { status: 410, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
	}
	const show = inline && INLINE_TYPES.has(f.mime);
	const type = ACTIVE_TYPES.has(f.mime) ? 'application/octet-stream' : f.mime.startsWith('text/') ? `${f.mime}; charset=utf-8` : f.mime;
	const body = /** @type {ReadableStream} */ (Readable.toWeb(fs.createReadStream(p)));
	return new Response(body, {
		headers: {
			'Content-Type': type,
			'Content-Length': String(stat.size),
			'Content-Disposition': contentDisposition(show ? 'inline' : 'attachment', f.name),
			'X-Content-Type-Options': 'nosniff',
			// Sandboxed with nothing allowed: no scripts, forms or plugins run in this origin, even if a document is
			// not what it claims. (Chrome's PDF viewer still renders PDFs under it.)
			'Content-Security-Policy': `sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; frame-ancestors ${show ? "'self'" : "'none'"}`,
			'X-Frame-Options': show ? 'SAMEORIGIN' : 'DENY',
			'Cross-Origin-Resource-Policy': 'same-origin',
			'Cache-Control': 'private, no-store',
			ETag: `"${f.sha256}"`
		}
	});
}
