// Builds a database as 0.9.0 left it: workspaces named after the owner's email and invite links stored in plain text,
// so e2e-plugin.sh can check that the start-up migration hashes the invites (the links keep working) and names the
// workspaces "<email>’s workspace". Prints the live invite token.
//   node tests/migration-090.mjs <db path>
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';

const db = new DatabaseSync(process.argv[2]);
db.exec(`
CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, password_hash TEXT NOT NULL,
	plan TEXT NOT NULL DEFAULT 'free', stripe_customer_id TEXT UNIQUE, stripe_subscription_id TEXT, subscription_status TEXT,
	current_period_end INTEGER, cancel_at INTEGER, created_at INTEGER NOT NULL);
CREATE TABLE workspaces (id INTEGER PRIMARY KEY, owner_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
	name TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE workspace_members (workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
	user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, role TEXT NOT NULL CHECK (role IN ('owner', 'member')),
	joined_at INTEGER NOT NULL, PRIMARY KEY (workspace_id, user_id));
CREATE TABLE workspace_invites (id INTEGER PRIMARY KEY, workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
	token TEXT NOT NULL UNIQUE, label TEXT NOT NULL DEFAULT '', created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, used_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
	used_at INTEGER, revoked_at INTEGER);
`);
const t = Math.floor(Date.now() / 1000);
db.prepare("INSERT INTO users (id, email, password_hash, plan, created_at) VALUES (3, 'owner@example.com', 'scrypt$x$y', 'starter', ?)").run(t);
db.prepare("INSERT INTO workspaces (id, owner_id, name, created_at) VALUES (5, 3, 'owner@example.com', ?)").run(t);
db.prepare("INSERT INTO workspace_members VALUES (5, 3, 'owner', ?)").run(t);
const live = crypto.randomBytes(24).toString('base64url');
db.prepare("INSERT INTO workspace_invites (workspace_id, token, label, created_by, created_at, expires_at) VALUES (5, ?, 'live', 3, ?, ?)").run(live, t, t + 86400);
db.prepare("INSERT INTO workspace_invites (workspace_id, token, label, created_by, created_at, expires_at, revoked_at) VALUES (5, ?, 'revoked', 3, ?, ?, ?)").run(crypto.randomBytes(24).toString('base64url'), t, t + 86400, t);
console.log(live);
