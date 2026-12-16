// Builds a database in the schema before workspaces (0.8.x), with a user, a web session, a plugin token and files,
// so e2e-plugin.sh can check that the migration keeps the account, sign-ins and files. Prints the session and token.
//   node tests/migration.mjs <db path>
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const db = new DatabaseSync(process.argv[2]);
db.exec(`
CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, password_hash TEXT NOT NULL,
	plan TEXT NOT NULL DEFAULT 'free', stripe_customer_id TEXT UNIQUE, stripe_subscription_id TEXT, subscription_status TEXT,
	current_period_end INTEGER, created_at INTEGER NOT NULL);
CREATE TABLE sessions (id_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
CREATE TABLE api_tokens (id INTEGER PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	name TEXT NOT NULL, created_at INTEGER NOT NULL, last_used_at INTEGER);
CREATE TABLE files (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, company TEXT NOT NULL, path TEXT NOT NULL,
	content BLOB NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL, version INTEGER NOT NULL, updated_at INTEGER NOT NULL,
	PRIMARY KEY (user_id, company, path));
`);
const t = Math.floor(Date.now() / 1000);
db.prepare("INSERT INTO users (id, email, password_hash, plan, created_at) VALUES (7, 'old@example.com', 'scrypt$x$y', 'pro', ?)").run(t);
db.prepare("INSERT INTO users (id, email, password_hash, plan, created_at) VALUES (9, 'other@example.com', 'scrypt$x$y', 'free', ?)").run(t);
const session = 'oldsession' + crypto.randomBytes(8).toString('hex');
const token = 'ukco_old' + crypto.randomBytes(8).toString('hex');
db.prepare('INSERT INTO sessions VALUES (?, 7, ?)').run(sha(session), t + 86400);
db.prepare("INSERT INTO api_tokens (token_hash, user_id, name, created_at) VALUES (?, 7, 'old plugin', ?)").run(sha(token), t);
const body = Buffer.from('# Old knowledge\n');
db.prepare("INSERT INTO files VALUES (7, 'old-ltd', 'knowledge/INDEX.md', ?, ?, ?, 3, ?)").run(body, body.length, sha(body), t);
console.log(session, token);
