import { DatabaseSync } from 'node:sqlite';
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
CREATE TABLE IF NOT EXISTS files (
	user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	company TEXT NOT NULL,
	path TEXT NOT NULL,
	content BLOB NOT NULL,
	size INTEGER NOT NULL,
	sha256 TEXT NOT NULL,
	version INTEGER NOT NULL,
	updated_at INTEGER NOT NULL,
	PRIMARY KEY (user_id, company, path)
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
	return db;
}

export const now = () => Math.floor(Date.now() / 1000);
