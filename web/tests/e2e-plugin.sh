#!/usr/bin/env bash
# End-to-end check of the website and the plugin's cloud client against a local build.
#   npm run build && bash tests/e2e-plugin.sh
set -euo pipefail
cd "$(dirname "$0")/.."
PORT=${PORT:-3123}
B=http://localhost:$PORT
P="$(cd .. && pwd)/scripts/ukco.py"
T=$(mktemp -d)
export DATABASE_PATH=$T/db.sqlite UKCO_SERVER_URL=$B UKCO_NO_BROWSER=1
unset UKCO_DEV UKCO_COMPANY
fail() { echo "FAIL: $*"; exit 1; }
ok() { echo "ok - $*"; }
sql() { node -e "const {DatabaseSync}=require('node:sqlite');const r=new DatabaseSync(process.argv[1]).prepare(process.argv[2]).all(...process.argv.slice(3));console.log(r.map(x=>Object.values(x).join('|')).join('\n'))" "$DATABASE_PATH" "$@" 2>/dev/null; }
wait_up() { for _ in $(seq 50); do curl -sf "$1/api/v1/health" >/dev/null && return; sleep 0.2; done; fail "server on $1 did not start"; }

# ---- migration: a database from before workspaces keeps its account, sign-ins and files
read -r OLD_SESSION OLD_TOKEN < <(node tests/migration.mjs "$T/old.sqlite" 2>/dev/null)
OB=http://localhost:$((PORT + 1))
DATABASE_PATH=$T/old.sqlite PORT=$((PORT + 1)) ORIGIN=$OB node build >"$T/old.log" 2>&1 &
OLD=$!
wait_up "$OB"
curl -s -H "Authorization: Bearer $OLD_TOKEN" "$OB/api/v1/me" | grep -q '"old-ltd"' && ok "migration: old plugin token still sees its files" || fail "migration: old token"
[ "$(curl -s -o /dev/null -w '%{http_code}' -b "ukco_session=$OLD_SESSION" "$OB/knowledge/old-ltd/knowledge/INDEX.md")" = 200 ] && ok "migration: old web session still works" || fail "migration: old session"
kill $OLD; wait $OLD 2>/dev/null || true
DATABASE_PATH=$T/old.sqlite PORT=$((PORT + 1)) ORIGIN=$OB node build >"$T/old.log" 2>&1 &
OLD=$!
wait_up "$OB"
kill $OLD; wait $OLD 2>/dev/null || true
[ "$(DATABASE_PATH=$T/old.sqlite sql 'SELECT COUNT(*) FROM workspaces')" = 2 ] && [ "$(DATABASE_PATH=$T/old.sqlite sql 'SELECT COUNT(*) FROM files WHERE workspace_id = (SELECT id FROM workspaces WHERE owner_id = 7)')" = 1 ] \
  && ok "migration: one personal workspace per user, files moved, idempotent on restart" || fail "migration: workspaces"

# ---- migration from 0.9.0: plain-text invite links are hashed (and keep working), workspaces get a name
LIVE=$(node tests/migration-090.mjs "$T/090.sqlite" 2>/dev/null)
for _ in 1 2; do
  DATABASE_PATH=$T/090.sqlite PORT=$((PORT + 1)) ORIGIN=$OB node build >"$T/old.log" 2>&1 &
  OLD=$!
  wait_up "$OB"
  curl -s "$OB/invite/$LIVE" | grep -q "invited you" || fail "migration 0.9.0: old invite link no longer works"
  kill $OLD; wait $OLD 2>/dev/null || true
done
DATABASE_PATH=$T/090.sqlite sql 'PRAGMA table_info(workspace_invites)' | grep -q '|token|' && fail "migration 0.9.0: plain token column kept"
[ "$(DATABASE_PATH=$T/090.sqlite sql 'SELECT COUNT(*) FROM workspace_invites WHERE token_hash = ?' "$(printf %s "$LIVE" | shasum -a 256 | cut -d' ' -f1)")" = 1 ] \
  && [ "$(DATABASE_PATH=$T/090.sqlite sql 'SELECT COUNT(*) FROM workspace_invites')" = 2 ] \
  && ok "migration 0.9.0: invite links stored hashed, old links still work, idempotent on restart" || fail "migration 0.9.0: invites"
[ "$(DATABASE_PATH=$T/090.sqlite sql 'SELECT name FROM workspaces WHERE id = 5')" = "owner@example.com’s workspace" ] \
  && ok "migration 0.9.0: workspaces named \"<email>’s workspace\"" || fail "migration 0.9.0: workspace name"

DATABASE_PATH=$T/db.sqlite PORT=$PORT ORIGIN=$B node build >"$T/server.log" 2>&1 &
SRV=$!
trap 'kill $SRV 2>/dev/null; rm -rf "$T"' EXIT
wait_up "$B"

dev() { export UKCO_HOME=$T/$1 UKCO_CREDENTIALS_FILE=$T/$1/credentials.json; mkdir -p "$UKCO_HOME"; }
# $1 = plan, $2 = email (default: every user)
set_plan() { if [ -n "${2:-}" ]; then sql "UPDATE users SET plan=? WHERE email=?" "$1" "$2@example.com" >/dev/null; else sql "UPDATE users SET plan=?" "$1" >/dev/null; fi; }
signup() { curl -s -c "$T/$1.jar" -b "$T/$1.jar" -o /dev/null -H "Origin: $B" -H "Accept: text/html" -d "email=$1@example.com&password=correcthorse1" "$B/create-account"; }
# web form post as a user: $1 = user, $2 = path, $3 = form data; prints the HTTP status
post() { curl -s -c "$T/$1.jar" -b "$T/$1.jar" -o "$T/out.html" -w '%{http_code}' -H "Origin: $B" -H "Accept: text/html" -d "$3" "$B$2"; }
get() { curl -s -c "$T/$1.jar" -b "$T/$1.jar" -o "$T/out.html" -w '%{http_code}' "$B$2"; }

signup e2e
cp "$T/e2e.jar" "$T/jar"
login() { # $1 = device name, $2 = user who approves (default e2e)
  dev "$1"
  python3 "$P" login --start --name "$1" >"$T/login.txt"
  local code; code=$(grep -o '[A-Z]\{4\}-[A-Z]\{4\}' "$T/login.txt" | head -1)
  curl -s -b "$T/${2:-e2e}.jar" -o /dev/null -H "Origin: $B" -H "Accept: text/html" -d "code=$code&decision=approve" "$B/device"
  python3 "$P" login --wait --timeout 30 >/dev/null
}
token_of() { python3 -c "import json,sys;print(list(json.load(open(sys.argv[1])).values())[0]['token'])" "$T/$1/credentials.json"; }

login d1
mkdir -p "$UKCO_HOME/companies/acme-ltd/knowledge"
echo '{"name": "Acme Ltd", "number": "12345678"}' >"$UKCO_HOME/companies/acme-ltd/profile.json"
printf '# Company knowledge\n## Open actions\n- (none)\n' >"$UKCO_HOME/companies/acme-ltd/knowledge/INDEX.md"
echo '{"active": "acme-ltd"}' >"$UKCO_HOME/config.json"
python3 "$P" cloud push 2>/dev/null && fail "free plan pushed" || ok "free plan is local only"

set_plan starter
python3 "$P" whoami | grep -q Starter && ok "whoami shows Starter" || fail "whoami shows Starter"
python3 "$P" cloud push | grep -q "2 pushed" && ok "push" || fail "push"

login d2
python3 "$P" cloud pull | grep -q "2 pulled" && ok "new device pulls a cloud-only company" || fail "new device pulls a cloud-only company"
grep -q acme-ltd "$UKCO_HOME/config.json" && ok "pulled company becomes active" || fail "pulled company becomes active"
echo "- from d2" >>"$UKCO_HOME/companies/acme-ltd/knowledge/INDEX.md"
python3 "$P" cloud sync | grep -q "1 pushed" && ok "edit pushed from d2" || fail "edit pushed from d2"

dev d1
echo "- from d1" >>"$UKCO_HOME/companies/acme-ltd/knowledge/INDEX.md"
python3 "$P" cloud sync | grep -q CONFLICT && ok "edit on both sides is a conflict" || fail "edit on both sides is a conflict"
python3 "$P" cloud push | grep -q "0 pushed" && ok "unmerged file is not pushed" || fail "unmerged file is not pushed"
c=$(ls "$UKCO_HOME"/companies/acme-ltd/.conflicts/knowledge/INDEX.md.cloud-v*)
{ cat "$c"; echo "- from d1"; } >"$T/merged" && cp "$T/merged" "$UKCO_HOME/companies/acme-ltd/knowledge/INDEX.md"
python3 "$P" cloud resolve knowledge/INDEX.md >/dev/null
python3 "$P" cloud sync | grep -q "1 pushed" && ok "merged copy pushed after resolve" || fail "merged copy pushed after resolve"

dev d2
python3 "$P" cloud sync | grep -q "1 pulled" && grep -q "from d1" "$UKCO_HOME/companies/acme-ltd/knowledge/INDEX.md" && ok "merge reaches d2" || fail "merge reaches d2"

mkdir -p "$UKCO_HOME/companies/beta-ltd" && echo '{"name":"Beta"}' >"$UKCO_HOME/companies/beta-ltd/profile.json"
{ python3 "$P" --company beta-ltd cloud push 2>&1 || true; } | grep -q "allows 1 company" && ok "Starter company limit" || fail "Starter company limit"

for u in /dashboard /knowledge /knowledge/acme-ltd /knowledge/acme-ltd/knowledge/INDEX.md "/knowledge?q=d1" /account /workspace "/workspace?invite=1" "/workspace?rename=1"; do
  [ "$(curl -s -b "$T/jar" -o /dev/null -w '%{http_code}' "$B$u")" = 200 ] || fail "$u"
done
ok "knowledge pages"
curl -s -b "$T/jar" "$B/knowledge/acme-ltd/knowledge/INDEX.md" | grep -q "from d1" && ok "file view shows content" || fail "file view shows content"
[ "$(curl -s -o /dev/null -w '%{http_code}' "$B/knowledge/acme-ltd")" = 303 ] && ok "signed out is redirected" || fail "signed out is redirected"

python3 "$P" logout >/dev/null
python3 "$P" cloud sync --quiet && ok "quiet sync when signed out" || fail "quiet sync when signed out"
dev d1
python3 "$P" whoami | grep -q "Signed in" && ok "d1 still signed in after d2 logout" || fail "d1 still signed in after d2 logout"

# ---------------------------------------------------------------- workspaces
WS=$(sql "SELECT id FROM workspaces WHERE owner_id = (SELECT id FROM users WHERE email = 'e2e@example.com')")
python3 "$P" whoami | grep -q "Workspace: e2e@example.com’s workspace (id $WS, owner" && ok "whoami prints the workspace" || fail "whoami prints the workspace"
for u in bob carol dave eve; do signup $u; done
set_plan free bob; set_plan free carol; set_plan free dave; set_plan free eve

[ "$(post eve /workspace?/invite note=x)" = 402 ] && ok "Free workspace cannot invite" || fail "Free workspace cannot invite"
# The link is shown once, in the answer to the form; only its hash is stored and the page never shows it again.
link_of() { grep -o 'invite/[A-Za-z0-9_-]\{20,\}' "$T/out.html" | head -1 | cut -d/ -f2; }
[ "$(post e2e /workspace?/invite note=for+bob)" = 200 ] && ok "owner creates an invite" || fail "owner creates an invite"
INV1=$(link_of)
[ -n "$INV1" ] && ok "the new invite link is shown once" || fail "invite link shown on creation"
[ "$(sql "SELECT COUNT(*) FROM workspace_invites WHERE token_hash = ?" "$(printf %s "$INV1" | shasum -a 256 | cut -d' ' -f1)")" = 1 ] \
  && ! sql "SELECT * FROM workspace_invites" | grep -q -- "$INV1" && ok "invite stored as a SHA-256 hash only" || fail "invite hashed"
get e2e '/workspace?tab=invites' >/dev/null
grep -q 'for bob' "$T/out.html" && ! grep -q -- "$INV1" "$T/out.html" && ok "pending invite listed by its note, without the link" || fail "pending invite listed"
[ "$(curl -s -o /dev/null -w '%{http_code}' "$B/invite/$INV1")" = 200 ] && ok "invite page opens signed out" || fail "invite page signed out"
[ "$(curl -s -o /dev/null -w '%{http_code}' -H "Origin: $B" -H "Accept: text/html" -d "" "$B/invite/$INV1")" = 303 ] && ok "accepting signed out goes to sign-in" || fail "accept signed out"
[ "$(post bob /invite/$INV1 '')" = 303 ] && ok "bob joins with the link" || fail "bob joins"
[ "$(post carol /invite/$INV1 '')" = 410 ] && ok "an invite works only once" || fail "invite reuse"

post e2e /workspace?/invite note=old >/dev/null
INV2=$(link_of)
sql "UPDATE workspace_invites SET expires_at = 1 WHERE label = 'old'" >/dev/null
[ "$(post carol /invite/$INV2 '')" = 410 ] && ok "an expired invite is refused" || fail "expired invite"

# Starter: 3 people. e2e + bob = 2, one pending invite fills the last place.
[ "$(post e2e /workspace?/invite note=for+carol)" = 200 ] || fail "third invite"
INV3=$(link_of)
[ "$(post e2e /workspace?/invite note=too+many)" = 402 ] && ok "seat limit at invite creation (pending invites count)" || fail "seat limit at creation"
sql "INSERT INTO workspace_members (workspace_id, user_id, role, joined_at) SELECT ?, id, 'member', 1 FROM users WHERE email = 'dave@example.com'" "$WS" >/dev/null
[ "$(post carol /invite/$INV3 '')" = 402 ] && ok "seat limit at acceptance" || fail "seat limit at acceptance"
sql "DELETE FROM workspace_members WHERE user_id = (SELECT id FROM users WHERE email = 'dave@example.com')" >/dev/null
[ "$(post carol /invite/$INV3 '')" = 303 ] && ok "carol joins when a place is free" || fail "carol joins"

# A member reads the workspace on the web, but cannot manage billing or people
BOBWS=$(sql "SELECT id FROM workspaces WHERE owner_id = (SELECT id FROM users WHERE email = 'bob@example.com')")
[ "$(get bob /knowledge/acme-ltd)" = 200 ] && ok "joining switches to the new workspace" || fail "join switches"
post bob /workspace?/switch "id=$BOBWS" >/dev/null
[ "$(get bob /knowledge/acme-ltd)" = 404 ] && ok "switcher: own workspace does not have it" || fail "switch to own"
[ "$(post bob /workspace?/switch "id=$WS&back=/knowledge")" = 303 ] || fail "switch"
[ "$(get bob /knowledge/acme-ltd/knowledge/INDEX.md)" = 200 ] && grep -q "from d1" "$T/out.html" && ok "member reads the shared knowledge after switching" || fail "member reads shared knowledge"
[ "$(post bob /account?/billing '')" = 403 ] && ok "member cannot manage billing" || fail "member billing"
[ "$(post bob /pricing?/checkout plan=pro)" = 403 ] && ok "member cannot buy a plan for the workspace" || fail "member checkout"
[ "$(post bob /workspace?/invite note=x)" = 403 ] && ok "member cannot invite" || fail "member invite"
CAROL=$(sql "SELECT id FROM users WHERE email = 'carol@example.com'")
[ "$(post bob /workspace?/remove id=$CAROL)" = 403 ] && ok "member cannot remove people" || fail "member remove"

# Someone outside the workspace gets nothing, by cookie or by API header
curl -s -b "$T/eve.jar" -b "ukco_ws=$WS" -o /dev/null -w '%{http_code}' "$B/knowledge/acme-ltd" | grep -q 404 && ok "outsider: forged workspace cookie shows nothing" || fail "outsider cookie"
curl -s -b "$T/eve.jar" -b "ukco_ws=$WS" -o /dev/null -w '%{http_code}' "$B/download/acme-ltd/profile.json" | grep -q 404 && ok "outsider: download refused" || fail "outsider download"
login e1 eve
EVE=$(token_of e1)
[ "$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $EVE" -H "X-Ukco-Workspace: $WS" "$B/api/v1/companies/acme-ltd/files/profile.json")" = 403 ] && ok "outsider: API with another workspace's id is refused" || fail "outsider API"
[ "$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $EVE" "$B/api/v1/companies/acme-ltd/files/profile.json")" = 404 ] && ok "outsider: own workspace does not have it" || fail "outsider own"
python3 "$P" cloud use "$WS" 2>/dev/null && fail "outsider could use the workspace" || ok "outsider cannot \`cloud use\` it"

# The member's plugin: list, choose, pull, push
login b1 bob
python3 "$P" cloud workspaces | grep -q "e2e@example.com" && ok "cloud workspaces lists the shared one" || fail "cloud workspaces"
BOB=$(token_of b1)
curl -s -H "Authorization: Bearer $BOB" "$B/api/v1/companies" | grep -q '"companies":\[\]' && ok "older plugins (no header) act on the personal workspace" || fail "no-header compat"
python3 "$P" whoami | grep -q "Plan: Free" && ok "member plugin starts in its own Free workspace" || fail "member default"
python3 "$P" cloud use e2e@example.com | grep -q "id $WS" && ok "cloud use <owner email>" || fail "cloud use"
python3 "$P" whoami | grep -q "member; the plan belongs to e2e@example.com" && ok "whoami shows the shared workspace" || fail "whoami shared"
python3 "$P" cloud pull --all | grep -q "pulled" && [ -f "$UKCO_HOME/companies/acme-ltd/knowledge/INDEX.md" ] && ok "member pulls the shared company" || fail "member pull"
echo "- from bob" >>"$UKCO_HOME/companies/acme-ltd/knowledge/INDEX.md"
python3 "$P" --company acme-ltd cloud push | grep -q "1 pushed" && ok "member pushes" || fail "member push"
[ "$(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $BOB" -H "X-Ukco-Workspace: $WS" "$B/api/v1/companies/acme-ltd/files/profile.json")" = 403 ] && ok "member cannot delete cloud files" || fail "member delete"
get e2e /knowledge/acme-ltd/knowledge/INDEX.md >/dev/null; grep -q "from bob" "$T/out.html" && ok "owner sees the member's change" || fail "owner sees member change"
python3 "$P" cloud use personal | grep -q "bob@example.com’s workspace" && ok "cloud use personal" || fail "cloud use personal"
python3 "$P" cloud use "$WS" >/dev/null

# Renaming: only the owner; the new name is what members and their plugins see
[ "$(post bob /workspace?/rename name=Nope)" = 403 ] && ok "member cannot rename the workspace" || fail "member rename"
[ "$(post e2e /workspace?/rename "name=$(printf 'x%.0s' $(seq 61))")" = 400 ] && ok "workspace name has a length limit" || fail "rename length"
[ "$(post e2e /workspace?/rename 'name=Acme+team')" = 200 ] && [ "$(sql "SELECT name FROM workspaces WHERE id = ?" "$WS")" = "Acme team" ] && ok "owner renames the workspace" || fail "rename"
get bob /workspace >/dev/null; grep -q "Acme team" "$T/out.html" && ok "members see the new name" || fail "member sees name"
python3 "$P" whoami | grep -q "Workspace: Acme team (id $WS" && ok "the plugin shows the new name" || fail "plugin name"
python3 "$P" cloud use "acme team" | grep -q "id $WS" && ok "cloud use <workspace name>" || fail "cloud use name"
[ "$(post e2e /workspace?/rename 'name=')" = 200 ] && [ "$(sql "SELECT name FROM workspaces WHERE id = ?" "$WS")" = "e2e@example.com’s workspace" ] && ok "an empty name goes back to the default" || fail "rename reset"

# Checkout from someone else's workspace: a clear message with a one-click switch to your own
post bob /pricing?/checkout plan=pro >/dev/null; grep -q "Switch to your workspace" "$T/out.html" && ok "checkout in another workspace offers a switch" || fail "checkout switch offer"

# Downgrade: members stay, no new invites, knowledge stays readable, uploads refused
set_plan free e2e
get e2e /workspace >/dev/null; grep -q "allows 1" "$T/out.html" && ok "over the seat limit after downgrade: notice" || fail "downgrade notice"
[ "$(post e2e /workspace?/invite note=x)" = 402 ] && ok "no invites after downgrade" || fail "downgrade invite"
[ "$(get bob /knowledge/acme-ltd)" = 200 ] && ok "members keep reading after downgrade" || fail "downgrade read"
echo "- after downgrade" >>"$UKCO_HOME/companies/acme-ltd/knowledge/INDEX.md"
{ python3 "$P" --company acme-ltd cloud push 2>&1 || true; } | grep -qi "plan" && ok "uploads refused after downgrade" || fail "downgrade push"
set_plan starter e2e

# Remove and leave
BOBID=$(sql "SELECT id FROM users WHERE email = 'bob@example.com'")
[ "$(post e2e /workspace?/remove id=$BOBID)" = 200 ] && ok "owner removes a member" || fail "remove"
[ "$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $BOB" -H "X-Ukco-Workspace: $WS" "$B/api/v1/companies")" = 403 ] && ok "removed member's plugin is refused" || fail "removed API"
{ python3 "$P" cloud sync 2>&1 || true; } | grep -q "no longer a member" && ok "removed member is told to switch" || fail "removed message"
[ "$(get bob /knowledge/acme-ltd)" = 404 ] && ok "removed member's web view falls back to own workspace" || fail "removed web"
post carol /workspace?/switch "id=$WS" >/dev/null
[ "$(post carol /workspace?/leave '')" = 303 ] && [ -z "$(sql "SELECT 1 FROM workspace_members WHERE workspace_id = ? AND user_id = ?" "$WS" "$CAROL")" ] && ok "member leaves" || fail "leave"
[ "$(post e2e /workspace?/leave '')" = 400 ] && ok "owner cannot leave own workspace" || fail "owner leave"
[ "$(post e2e /workspace?/deleteData '')" = 400 ] && ok "deleting cloud data needs the confirmation box" || fail "delete confirm"
[ "$(post bob /workspace?/deleteData confirm=yes)" = 403 ] || [ "$(sql "SELECT COUNT(*) FROM files WHERE workspace_id = ?" "$WS")" != 0 ] || fail "non-member deleted data"
[ "$(post e2e /workspace?/deleteData confirm=yes)" = 200 ] && [ "$(sql "SELECT COUNT(*) FROM files WHERE workspace_id = ?" "$WS")" = 0 ] && ok "owner deletes the workspace's cloud knowledge" || fail "delete data"
for u in / /pricing /terms /privacy /local /sign-in /create-account; do [ "$(curl -s -o /dev/null -w '%{http_code}' "$B$u")" = 200 ] || fail "$u"; done
[ "$(curl -s -o /dev/null -w '%{http_code}' "$B/workspace")" = 303 ] && ok "public pages; /workspace needs sign-in" || fail "/workspace signed out"
curl -s "$B/pricing" | grep -q "Up to 10 people" && ok "pricing shows seats" || fail "pricing seats"

# ---------------------------------------------------------------- administrators and complimentary plans
EVEID=$(sql "SELECT id FROM users WHERE email = 'eve@example.com'")
me_plan() { curl -s -H "Authorization: Bearer $EVE" "$B/api/v1/me" | python3 -c "import json,sys;d=json.load(sys.stdin);print(d['plan']['id'], d['account_plan'])"; }
[ "$(curl -s -o /dev/null -w '%{http_code}' "$B/admin")" = 404 ] && ok "admin: signed out gets 404" || fail "admin signed out"
[ "$(get eve /admin)" = 404 ] && ok "admin: non-admin gets 404" || fail "admin non-admin page"
[ "$(post eve /admin?/plan "user=$EVEID&plan=pro")" = 404 ] && ok "admin: non-admin action gets 404" || fail "admin non-admin action"
[ "$(post eve /account?/adminPlan plan=pro)" = 404 ] && ok "admin: non-admin account control gets 404" || fail "admin non-admin account action"
[ -z "$(sql "SELECT plan_override FROM users WHERE id = ?" "$EVEID")" ] || fail "non-admin changed a plan"
get eve /dashboard >/dev/null; grep -q 'href="/admin"' "$T/out.html" && fail "non-admin sees the Admin menu item" || ok "admin: no menu item for non-admins"
# dave becomes an administrator (sign-ups are rate limited, so reuse an account)
ROOTID=$(sql "SELECT id FROM users WHERE email = 'dave@example.com'")
sql "UPDATE users SET is_admin = 1 WHERE id = ?" "$ROOTID" >/dev/null
[ "$(get dave /admin)" = 200 ] && grep -q "eve@example.com" "$T/out.html" && ok "admin: admin sees the user list" || fail "admin list"
get dave /dashboard >/dev/null; grep -q 'href="/admin"' "$T/out.html" && ok "admin: menu item for admins" || fail "admin menu item"
get dave "/admin?q=eve" >/dev/null; grep -q "eve@example.com" "$T/out.html" && ! grep -q "bob@example.com" "$T/out.html" && ok "admin: search by email" || fail "admin search"
[ "$(me_plan)" = "free free" ] || fail "eve starts on free"
[ "$(post eve /workspace?/invite note=x)" = 402 ] || fail "eve cannot invite on free"
[ "$(post dave /admin?/plan "user=$EVEID&plan=gold")" = 400 ] && ok "admin: unknown plan refused" || fail "admin bad plan"
[ "$(post dave /admin?/plan "user=$EVEID&plan=pro")" = 200 ] && [ "$(sql "SELECT plan_override FROM users WHERE id = ?" "$EVEID")" = pro ] && ok "admin: sets an override" || fail "admin set"
[ "$(sql "SELECT admin_id, target_id, action, old, new FROM admin_audit")" = "$ROOTID|$EVEID|plan_override||pro" ] && ok "admin: change kept in admin_audit" || fail "admin audit"
grep -q "admin $ROOTID set plan_override of user $EVEID: none -> pro" "$T/server.log" && ok "admin: change logged" || fail "admin log"
[ "$(me_plan)" = "pro pro" ] && ok "override: plugin /me reports the effective plan" || fail "override /me"
[ "$(post eve /workspace?/invite note=comp)" = 200 ] && ok "override: Free→Pro lifts the seat limit" || fail "override seats"
[ "$(curl -s -o /dev/null -w '%{http_code}' -X PUT -H "Authorization: Bearer $EVE" -H "X-Base-Version: 0" -H "Content-Type: application/octet-stream" --data-binary 'hello' "$B/api/v1/companies/eve-ltd/files/notes.md")" = 200 ] && ok "override: Free→Pro allows cloud storage" || fail "override storage"
get eve /account >/dev/null; grep -q "Complimentary plan set by an administrator" "$T/out.html" && ok "override: account page says it is complimentary" || fail "override account text"
curl -s -b "$T/eve.jar" "$B/pricing" | grep -q "You are on this plan" && ok "override: pricing marks the plan" || fail "override pricing"
sql "UPDATE users SET stripe_customer_id = 'cus_eve' WHERE id = ?" "$EVEID" >/dev/null
DATABASE_PATH=$T/db.sqlite STRIPE_PRICE_STARTER=price_starter node tests/stripe-subscription.mjs cus_eve active price_starter 2>/dev/null
DATABASE_PATH=$T/db.sqlite node tests/stripe-subscription.mjs cus_eve canceled 2>/dev/null
[ "$(sql "SELECT plan, plan_override, subscription_status FROM users WHERE id = ?" "$EVEID")" = "free|pro|canceled" ] && [ "$(me_plan)" = "pro pro" ] \
  && ok "override: Stripe subscription events do not clear it" || fail "override vs stripe"
[ "$(post dave /account?/adminPlan plan=starter)" = 200 ] && get dave /account >/dev/null && grep -q "Set by you as administrator" "$T/out.html" && get dave '/account?tab=admin' >/dev/null && grep -q "Plan (administrator)" "$T/out.html" \
  && ok "admin: sets own plan on the account page" || fail "admin own plan"
[ "$(post dave /admin?/plan "user=$EVEID&plan=")" = 200 ] && [ -z "$(sql "SELECT plan_override FROM users WHERE id = ?" "$EVEID")" ] && [ "$(me_plan)" = "free free" ] \
  && ok "admin: clears an override (back to the paid plan)" || fail "admin clear"
[ "$(sql "SELECT COUNT(*) FROM admin_audit")" = 3 ] || fail "audit rows"
sql "UPDATE users SET is_admin = 0 WHERE id = ?" "$ROOTID" >/dev/null
[ "$(get dave /admin)" = 404 ] && [ "$(post dave /admin?/plan "user=$EVEID&plan=pro")" = 404 ] && ok "admin: removing admin in the database takes effect at once" || fail "admin revoke"

python3 tests/local-bridge.py >"$T/bridge.txt" && ok "local bridge tests ($(grep -c '^ok' "$T/bridge.txt"))" || { cat "$T/bridge.txt"; fail "local bridge"; }
echo "all passed"
