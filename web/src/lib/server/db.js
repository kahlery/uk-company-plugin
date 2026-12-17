import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/** @type {DatabaseSync | null} */
let db = null;

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
	id INTEGER PRIMARY KEY,
	email TEXT NOT NULL UNIQUE COLLATE NOCASE,
	password_hash TEXT NOT NULL,
	plan TEXT NOT NULL DEFAULT 'free',
	stripe_customer_id TEXT UNIQUE,
	stripe_subscription_id TEXT,
	subscription_status TEXT,
	current_period_end INTEGER,
	cancel_at INTEGER,
	created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
	id_hash TEXT PRIMARY KEY,
	user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS api_tokens (
	id INTEGER PRIMARY KEY,
	token_hash TEXT NOT NULL UNIQUE,
	user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	name TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	last_used_at INTEGER
);
CREATE TABLE IF NOT EXISTS device_codes (
	device_code_hash TEXT PRIMARY KEY,
	user_code TEXT NOT NULL UNIQUE,
	client_name TEXT NOT NULL,
	user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
	status TEXT NOT NULL DEFAULT 'pending',
	expires_at INTEGER NOT NULL,
	last_poll_at INTEGER
);
CREATE TABLE IF NOT EXISTS workspaces (
	id INTEGER PRIMARY KEY,
	owner_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
	name TEXT NOT NULL,
	created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS workspace_members (
	workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
	user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'member')),
	joined_at INTEGER NOT NULL,
	PRIMARY KEY (workspace_id, user_id)
);
CREATE INDEX IF NOT EXISTS workspace_members_user ON workspace_members(user_id);
-- Who receives the plugin's emails (deadline reminders, the weekly update) for a workspace: members only. The owner and
-- admins add and remove anyone; a member can only take themselves off (and back on).
CREATE TABLE IF NOT EXISTS workspace_mail_list (
	workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
	user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	added_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
	added_at INTEGER NOT NULL,
	PRIMARY KEY (workspace_id, user_id)
);
CREATE TABLE IF NOT EXISTS workspace_invites (
	id INTEGER PRIMARY KEY,
	workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
	token_hash TEXT NOT NULL UNIQUE,
	label TEXT NOT NULL DEFAULT '',
	created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	created_at INTEGER NOT NULL,
	expires_at INTEGER NOT NULL,
	used_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
	used_at INTEGER,
	revoked_at INTEGER
);
CREATE TABLE IF NOT EXISTS files (
	workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
	company TEXT NOT NULL,
	path TEXT NOT NULL,
	content BLOB NOT NULL,
	size INTEGER NOT NULL,
	sha256 TEXT NOT NULL,
	version INTEGER NOT NULL,
	updated_at INTEGER NOT NULL,
	PRIMARY KEY (workspace_id, company, path)
);
CREATE TABLE IF NOT EXISTS admin_audit (
	id INTEGER PRIMARY KEY,
	admin_id INTEGER NOT NULL,
	target_id INTEGER NOT NULL,
	action TEXT NOT NULL,
	old TEXT,
	new TEXT,
	at INTEGER NOT NULL
);
-- UK Company Drive: the documents themselves are files on disk (DRIVE_DIR/<workspace id>/<id>), never named after
-- anything a user typed; this is their metadata. company is a company slug or 'general'; folder is '' or a
-- path like 'HMRC/2025' inside it. Every folder, including each ancestor, has a row in drive_folders.
CREATE TABLE IF NOT EXISTS drive_files (
	id TEXT PRIMARY KEY,
	workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
	company TEXT NOT NULL,
	folder TEXT NOT NULL DEFAULT '' COLLATE NOCASE,
	name TEXT NOT NULL COLLATE NOCASE,
	size INTEGER NOT NULL,
	mime TEXT NOT NULL,
	sha256 TEXT NOT NULL,
	uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL,
	UNIQUE (workspace_id, company, folder, name)
);
CREATE INDEX IF NOT EXISTS drive_files_recent ON drive_files(workspace_id, updated_at);
CREATE TABLE IF NOT EXISTS drive_folders (
	workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
	company TEXT NOT NULL,
	path TEXT NOT NULL COLLATE NOCASE,
	created_at INTEGER NOT NULL,
	PRIMARY KEY (workspace_id, company, path)
);
CREATE TABLE IF NOT EXISTS stripe_events (
	id TEXT PRIMARY KEY,
	received_at INTEGER NOT NULL
);
`;

export function getDb() {
	if (db) return db;
	const file = process.env.DATABASE_PATH || path.resolve('data/ukcompany.sqlite');
	if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
	db = new DatabaseSync(file);
	db.exec(SCHEMA);
	// Columns added after the first release: CREATE TABLE IF NOT EXISTS leaves an existing table as it was.
	const cols = new Set(/** @type {any[]} */ (db.prepare('PRAGMA table_info(users)').all()).map((c) => c.name));
	if (!cols.has('cancel_at')) db.exec('ALTER TABLE users ADD COLUMN cancel_at INTEGER');
	// Administrators are marked only here, in the database (see README); there is no way to become one on the site.
	if (!cols.has('is_admin')) db.exec('ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0');
	// A plan given by an administrator without payment. It wins over `plan`, which only Stripe webhooks change.
	if (!cols.has('plan_override')) db.exec('ALTER TABLE users ADD COLUMN plan_override TEXT');
	migrateWorkspaces(db);
	migrateInvites(db);
	migrateRoles(db);
	migrateMailList(db);
	return db;
}

/** Every user owns one personal workspace (created here for accounts made before workspaces existed), and files
 * belong to a workspace instead of a user. Safe to run on every start. @param {DatabaseSync} db */
function migrateWorkspaces(db) {
	db.exec('BEGIN IMMEDIATE');
	try {
		ensurePersonalWorkspaces(db);
		// Once: workspaces made before they could be renamed were named after the owner's email address.
		if (Number(/** @type {any} */ (db.prepare('PRAGMA user_version').get()).user_version) < 1) {
			db.prepare("UPDATE workspaces SET name = (SELECT email FROM users WHERE id = owner_id) || '’s workspace' WHERE name = (SELECT email FROM users WHERE id = owner_id)").run();
			db.exec('PRAGMA user_version = 1');
		}
		const fileCols = new Set(/** @type {any[]} */ (db.prepare('PRAGMA table_info(files)').all()).map((c) => c.name));
		if (fileCols.has('user_id') && !fileCols.has('workspace_id')) {
			db.exec(`CREATE TABLE files_new (
				workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
				company TEXT NOT NULL, path TEXT NOT NULL, content BLOB NOT NULL, size INTEGER NOT NULL,
				sha256 TEXT NOT NULL, version INTEGER NOT NULL, updated_at INTEGER NOT NULL,
				PRIMARY KEY (workspace_id, company, path));
			INSERT INTO files_new (workspace_id, company, path, content, size, sha256, version, updated_at)
				SELECT w.id, f.company, f.path, f.content, f.size, f.sha256, f.version, f.updated_at
				FROM files f JOIN workspaces w ON w.owner_id = f.user_id;
			DROP TABLE files;
			ALTER TABLE files_new RENAME TO files;`);
		}
		db.exec('COMMIT');
	} catch (e) {
		if (db.isTransaction) db.exec('ROLLBACK');
		throw e;
	}
}

/** Invite links are stored as a SHA-256 hash, like sessions and plugin tokens: the full link is shown once, when it is
 * created. Databases from 0.9.0 kept the link itself in a `token` column; this rebuilds the table with the hash.
 * Safe to run on every start. @param {DatabaseSync} db */
function migrateInvites(db) {
	const cols = new Set(/** @type {any[]} */ (db.prepare('PRAGMA table_info(workspace_invites)').all()).map((c) => c.name));
	if (!cols.has('token')) return;
	db.exec('BEGIN IMMEDIATE');
	try {
		db.exec(`CREATE TABLE workspace_invites_new (
			id INTEGER PRIMARY KEY,
			workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
			token_hash TEXT NOT NULL UNIQUE,
			label TEXT NOT NULL DEFAULT '',
			created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
			created_at INTEGER NOT NULL,
			expires_at INTEGER NOT NULL,
			used_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
			used_at INTEGER,
			revoked_at INTEGER)`);
		const ins = db.prepare(
			'INSERT INTO workspace_invites_new (id, workspace_id, token_hash, label, created_by, created_at, expires_at, used_by, used_at, revoked_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
		);
		for (const r of /** @type {any[]} */ (db.prepare('SELECT * FROM workspace_invites').all())) {
			const hash = crypto.createHash('sha256').update(String(r.token)).digest('hex');
			ins.run(r.id, r.workspace_id, hash, r.label, r.created_by, r.created_at, r.expires_at, r.used_by, r.used_at, r.revoked_at);
		}
		db.exec('DROP TABLE workspace_invites; ALTER TABLE workspace_invites_new RENAME TO workspace_invites;');
		db.exec('COMMIT');
	} catch (e) {
		if (db.isTransaction) db.exec('ROLLBACK');
		throw e;
	}
}

/** Workspaces from before 0.11.0 allow only the roles owner and member: rebuild workspace_members so that 'admin' is
 * allowed too. Every row keeps its role. Safe to run on every start. @param {DatabaseSync} db */
function migrateRoles(db) {
	const t = /** @type {any} */ (db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'workspace_members'").get());
	if (!t || String(t.sql).includes("'admin'")) return;
	db.exec('BEGIN IMMEDIATE');
	try {
		db.exec(`CREATE TABLE workspace_members_new (
			workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
			user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
			role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'member')),
			joined_at INTEGER NOT NULL,
			PRIMARY KEY (workspace_id, user_id));
		INSERT INTO workspace_members_new (workspace_id, user_id, role, joined_at) SELECT workspace_id, user_id, role, joined_at FROM workspace_members;
		DROP TABLE workspace_members;
		ALTER TABLE workspace_members_new RENAME TO workspace_members;
		CREATE INDEX IF NOT EXISTS workspace_members_user ON workspace_members(user_id);`);
		db.exec('COMMIT');
	} catch (e) {
		if (db.isTransaction) db.exec('ROLLBACK');
		throw e;
	}
}

/** Once (user_version 2): every workspace's owner is put on its mail list. Run once, so an owner who later takes
 * themselves off stays off. New workspaces get their owner in ensurePersonalWorkspaces. @param {DatabaseSync} db */
function migrateMailList(db) {
	if (Number(/** @type {any} */ (db.prepare('PRAGMA user_version').get()).user_version) >= 2) return;
	db.exec('BEGIN IMMEDIATE');
	try {
		db.prepare('INSERT OR IGNORE INTO workspace_mail_list (workspace_id, user_id, added_by, added_at) SELECT id, owner_id, owner_id, ? FROM workspaces').run(now());
		db.exec('PRAGMA user_version = 2');
		db.exec('COMMIT');
	} catch (e) {
		if (db.isTransaction) db.exec('ROLLBACK');
		throw e;
	}
}

/** The name a new workspace gets; the owner can rename it. @param {string} email */
export const defaultWorkspaceName = (email) => `${email}’s workspace`;

/** @param {DatabaseSync} db */
export function ensurePersonalWorkspaces(db) {
	const t = now();
	const created = /** @type {any[]} */ (
		db.prepare("INSERT INTO workspaces (owner_id, name, created_at) SELECT id, email || '’s workspace', ? FROM users WHERE id NOT IN (SELECT owner_id FROM workspaces) RETURNING id, owner_id").all(t)
	);
	// A new workspace starts with its owner on the mail list (they can take themselves off).
	const onList = db.prepare('INSERT OR IGNORE INTO workspace_mail_list (workspace_id, user_id, added_by, added_at) VALUES (?, ?, ?, ?)');
	for (const w of created) onList.run(w.id, w.owner_id, w.owner_id, t);

	db.prepare(
		`INSERT INTO workspace_members (workspace_id, user_id, role, joined_at)
		 SELECT w.id, w.owner_id, 'owner', ? FROM workspaces w
		 WHERE NOT EXISTS (SELECT 1 FROM workspace_members m WHERE m.workspace_id = w.id AND m.user_id = w.owner_id)`
	).run(t);
}

export const now = () => Math.floor(Date.now() / 1000);
