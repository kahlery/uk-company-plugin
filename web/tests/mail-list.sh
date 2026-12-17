#!/usr/bin/env bash
# Workspace roles (owner, admin, member), the workspace mail list, `ukco cloud mail-list`, and checkout for site
# administrators, against a local build. Never touches ~/.ukco or the Keychain.
#   npm run build && bash tests/mail-list.sh
set -euo pipefail
cd "$(dirname "$0")/.."
PORT=${PORT:-3123}
PORT=$((PORT + 5))
B=http://localhost:$PORT
P="$(cd .. && pwd)/scripts/ukco.py"
T=$(mktemp -d)
export DATABASE_PATH=$T/db.sqlite UKCO_SERVER_URL=$B UKCO_NO_BROWSER=1 UKCO_KEYCHAIN=0
export UKCO_HOME=$T/nobody UKCO_CREDENTIALS_FILE=$T/nobody/credentials.json
unset UKCO_DEV UKCO_COMPANY
fail() { echo "FAIL: $*"; [ -f "$T/server.log" ] && tail -20 "$T/server.log"; exit 1; }
ok() { echo "ok - $*"; }
sql() { node -e "const {DatabaseSync}=require('node:sqlite');const r=new DatabaseSync(process.argv[1]).prepare(process.argv[2]).all(...process.argv.slice(3));console.log(r.map(x=>Object.values(x).join('|')).join('\n'))" "$DATABASE_PATH" "$@" 2>/dev/null; }
wait_up() { for _ in $(seq 50); do curl -sf "$1/api/v1/health" >/dev/null && return; sleep 0.2; done; fail "server on $1 did not start"; }

# ---- migration: roles are kept, 'admin' becomes possible, the owner is put on the mail list once
node tests/migration-090.mjs "$T/old.sqlite" >/dev/null 2>&1
OLDDB=$T/old.sqlite
DATABASE_PATH=$OLDDB sql "INSERT INTO users (id, email, password_hash, created_at) VALUES (4, 'mem@example.com', 'scrypt\$x\$y', 1)" >/dev/null
DATABASE_PATH=$OLDDB sql "INSERT INTO workspace_members VALUES (5, 4, 'member', 1)" >/dev/null
start_old() { DATABASE_PATH=$OLDDB PORT=$((PORT + 1)) ORIGIN=http://localhost:$((PORT + 1)) node build >"$T/old.log" 2>&1 & OLD=$!; wait_up "http://localhost:$((PORT + 1))"; kill $OLD; wait $OLD 2>/dev/null || true; }
start_old
DATABASE_PATH=$OLDDB sql "SELECT sql FROM sqlite_master WHERE name = 'workspace_members'" | grep -q "'admin'" && ok "migration: workspace_members allows the admin role" || fail "migration: admin role"
[ "$(DATABASE_PATH=$OLDDB sql "SELECT user_id || ':' || role FROM workspace_members WHERE workspace_id = 5 ORDER BY user_id" | tr '\n' ' ')" = "3:owner 4:member " ] && ok "migration: existing roles unchanged" || fail "migration: roles"
[ "$(DATABASE_PATH=$OLDDB sql "SELECT workspace_id || ':' || user_id FROM workspace_mail_list ORDER BY 1" | tr '\n' ' ')" = "5:3 6:4 " ] && ok "migration: each owner is on their workspace's mail list, members are not" || fail "migration: mail list"
DATABASE_PATH=$OLDDB sql "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'workspace_members_user'" | grep -q . || fail "migration: index lost"
DATABASE_PATH=$OLDDB sql "DELETE FROM workspace_mail_list WHERE user_id = 3" >/dev/null
start_old
[ "$(DATABASE_PATH=$OLDDB sql "SELECT COUNT(*) FROM workspace_mail_list WHERE user_id = 3")" = 0 ] && [ "$(DATABASE_PATH=$OLDDB sql "SELECT COUNT(*) FROM workspace_members")" = 3 ] \
  && ok "migration: idempotent (an owner who left the list stays off after a restart)" || fail "migration: idempotent"

DATABASE_PATH=$DATABASE_PATH PORT=$PORT ORIGIN=$B node build >"$T/server.log" 2>&1 &
SRV=$!
trap 'kill $SRV 2>/dev/null; rm -rf "$T"' EXIT
wait_up "$B"

signup() { curl -s -c "$T/$1.jar" -b "$T/$1.jar" -o /dev/null -H "Origin: $B" -H "Accept: text/html" -d "email=$1@example.com&password=correcthorse1" "$B/create-account"; }
post() { curl -s -c "$T/$1.jar" -b "$T/$1.jar" -o "$T/out.html" -w '%{http_code}' -H "Origin: $B" -H "Accept: text/html" -d "$3" "$B$2"; }
get() { curl -s -c "$T/$1.jar" -b "$T/$1.jar" -o "$T/out.html" -w '%{http_code}' "$B$2"; }
uid() { sql "SELECT id FROM users WHERE email = ?" "$1@example.com"; }
link_of() { grep -o 'invite/[A-Za-z0-9_-]\{20,\}' "$T/out.html" | head -1 | cut -d/ -f2; }
role_of() { sql "SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?" "$WS" "$(uid "$1")"; }
on_list() { [ "$(sql "SELECT COUNT(*) FROM workspace_mail_list WHERE workspace_id = ? AND user_id = ?" "$WS" "$(uid "$1")")" = 1 ]; }
mail() { post "$1" /workspace?/mail "id=$(uid "$2")&on=$3"; }
dev() { export UKCO_HOME=$T/$1 UKCO_CREDENTIALS_FILE=$T/$1/credentials.json; mkdir -p "$UKCO_HOME"; }
login() { # $1 = device name, $2 = user who approves
  dev "$1"
  python3 "$P" login --start --name "$1" >"$T/login.txt"
  local code; code=$(grep -o '[A-Z]\{4\}-[A-Z]\{4\}' "$T/login.txt" | head -1)
  curl -s -b "$T/$2.jar" -o /dev/null -H "Origin: $B" -H "Accept: text/html" -d "code=$code&decision=approve" "$B/device"
  python3 "$P" login --wait --timeout 30 >/dev/null
}
token_of() { python3 -c "import json,sys;print(list(json.load(open(sys.argv[1])).values())[0]['token'])" "$T/$1/credentials.json"; }

# Sign-ups are rate limited (5 an hour per address): olga owns the workspace, adam becomes an admin, mia and max are
# members, zed is outside it (and later a site administrator).
for u in olga adam mia max zed; do signup $u; done
sql "UPDATE users SET plan = 'pro' WHERE email = 'olga@example.com'" >/dev/null
WS=$(sql "SELECT id FROM workspaces WHERE owner_id = ?" "$(uid olga)")
ZEDWS=$(sql "SELECT id FROM workspaces WHERE owner_id = ?" "$(uid zed)")
on_list olga && ok "a new workspace starts with its owner on the mail list" || fail "owner on list"
for u in adam mia max; do
  [ "$(post olga /workspace?/invite "note=$u")" = 200 ] || fail "invite $u"
  [ "$(post $u "/invite/$(link_of)" '')" = 303 ] || fail "$u joins"
done
! on_list adam && ! on_list mia && ! on_list max && ok "new members are not added to the mail list automatically" || fail "members added automatically"
get olga '/workspace?tab=mail' >/dev/null; grep -q "New members are not added automatically" "$T/out.html" && ok "the owner sees the hint" || fail "hint"

# ---- roles: only the owner promotes and demotes
[ "$(post mia /workspace?/role "id=$(uid max)&role=admin")" = 403 ] && ok "a member cannot change roles" || fail "member role"
[ "$(post olga /workspace?/role "id=$(uid adam)&role=admin")" = 200 ] && [ "$(role_of adam)" = admin ] && ok "the owner makes a member an admin" || fail "promote"
[ "$(post adam /workspace?/role "id=$(uid mia)&role=admin")" = 403 ] && [ "$(role_of mia)" = member ] && ok "an admin cannot change roles" || fail "admin role"
[ "$(post olga /workspace?/role "id=$(uid olga)&role=member")" = 400 ] && [ "$(role_of olga)" = owner ] && ok "the owner's role cannot change" || fail "owner role"
[ "$(post olga /workspace?/role "id=$(uid mia)&role=owner")" = 400 ] && ok "only admin or member can be given" || fail "bad role"
get olga /workspace >/dev/null; grep -q "Make member" "$T/out.html" && grep -q "Make admin" "$T/out.html" && ok "the owner sees Make admin / Make member" || fail "role buttons"
get adam /workspace >/dev/null; ! grep -q "Make admin" "$T/out.html" && grep -q ">Admin<" "$T/out.html" && ok "an admin sees roles but no role buttons" || fail "admin view"

# ---- what an admin can and cannot do
[ "$(post adam /workspace?/invite note=by+adam)" = 200 ] && ok "an admin invites" || fail "admin invite"
INV=$(sql "SELECT id FROM workspace_invites WHERE label = 'by adam'")
[ "$(post adam /workspace?/revoke "id=$INV")" = 200 ] && [ -n "$(sql "SELECT revoked_at FROM workspace_invites WHERE id = ?" "$INV")" ] && ok "an admin revokes an invite" || fail "admin revoke"
[ "$(post adam /workspace?/remove "id=$(uid olga)")" = 400 ] && ok "an admin cannot remove the owner" || fail "admin removes owner"
post olga /workspace?/role "id=$(uid mia)&role=admin" >/dev/null
[ "$(post adam /workspace?/remove "id=$(uid mia)")" = 403 ] && [ "$(role_of mia)" = admin ] && ok "an admin cannot remove another admin" || fail "admin removes admin"
[ "$(post olga /workspace?/role "id=$(uid mia)&role=member")" = 200 ] && [ "$(role_of mia)" = member ] && ok "the owner makes an admin a member again" || fail "demote"
[ "$(post adam /account?/billing '')" = 403 ] && ok "an admin cannot manage billing" || fail "admin billing"
[ "$(post adam /pricing?/checkout plan=starter)" = 403 ] && ok "an admin cannot buy a plan for the workspace" || fail "admin checkout"
[ "$(post adam /workspace?/rename name=Nope)" = 403 ] && ok "an admin cannot rename the workspace" || fail "admin rename"
[ "$(post adam /workspace?/deleteData confirm=yes)" = 403 ] && ok "an admin cannot delete the workspace's cloud data" || fail "admin delete data"
login a1 adam
python3 "$P" cloud use "$WS" >/dev/null
ADAM=$(token_of a1)
[ "$(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $ADAM" -H "X-Ukco-Workspace: $WS" -H "Content-Type: application/json" "$B/api/v1/companies/acme-ltd/files/profile.json")" = 403 ] \
  && ok "an admin cannot delete cloud files" || fail "admin deletes files"
[ "$(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $ADAM" -H "X-Ukco-Workspace: $WS" -H "Content-Type: application/json" "$B/api/v1/drive/files/doc_0123456789abcdef")" = 403 ] \
  && ok "an admin cannot delete Drive documents" || fail "admin deletes drive"

# ---- mail list permissions
[ "$(mail olga mia 1)" = 200 ] && on_list mia && ok "the owner adds a member to the mail list" || fail "owner adds"
[ "$(mail adam max 1)" = 200 ] && on_list max && ok "an admin adds a member" || fail "admin adds"
[ "$(mail adam olga 0)" = 200 ] && ! on_list olga && [ "$(mail adam olga 1)" = 200 ] && on_list olga && ok "an admin takes anyone off and back on" || fail "admin changes owner"
[ "$(mail mia max 0)" = 403 ] && on_list max && ok "a member cannot take someone else off" || fail "member removes other"
[ "$(mail mia adam 1)" = 403 ] && ! on_list adam && ok "a member cannot add someone else" || fail "member adds other"
[ "$(mail mia mia 0)" = 200 ] && ! on_list mia && ok "a member takes themselves off" || fail "member off"
[ "$(mail mia mia 1)" = 200 ] && on_list mia && ok "and back on" || fail "member on"
[ "$(mail olga zed 1)" = 404 ] && [ "$(sql "SELECT COUNT(*) FROM workspace_mail_list WHERE user_id = ?" "$(uid zed)")" = 1 ] && ok "only members can be on the list (no outsiders)" || fail "outsider added"
[ "$(mail zed mia 0)" = 404 ] && on_list mia && ok "a non-member cannot change the list" || fail "non-member"
[ "$(curl -s -b "$T/zed.jar" -b "ukco_ws=$WS" -o /dev/null -w '%{http_code}' -H "Origin: $B" -H "Accept: text/html" -d "id=$(uid mia)&on=0" "$B/workspace?/mail")" = 404 ] && on_list mia \
  && ok "a forged workspace cookie does not help" || fail "forged cookie"
[ "$(mail zed zed 0)" = 200 ] && [ -z "$(sql "SELECT 1 FROM workspace_mail_list WHERE workspace_id = ? AND user_id = ?" "$WS" "$(uid zed)")" ] && [ -z "$(sql "SELECT 1 FROM workspace_mail_list WHERE workspace_id = ?" "$ZEDWS")" ] \
  && ok "changes stay in the actor's own workspace (cross-workspace)" || fail "cross-workspace"
mail zed zed 1 >/dev/null
get mia '/workspace?tab=mail' >/dev/null; grep -q "You can take yourself off the list" "$T/out.html" && [ "$(grep -o 'role="switch"[^>]*disabled' "$T/out.html" | wc -l | tr -d ' ')" = 3 ] && ok "a member sees the others' switches disabled" || fail "member view"

# ---- API and plugin
login m1 mia
python3 "$P" cloud use "$WS" >/dev/null
MIA=$(token_of m1)
curl -s -H "Authorization: Bearer $MIA" "$B/api/v1/workspaces/$WS/mail-list" | grep -q '"mail_list":\["olga@example.com","mia@example.com","max@example.com"\]' && ok "API: a member reads the mail list" || fail "API mail list"
[ "$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $MIA" "$B/api/v1/workspaces/$ZEDWS/mail-list")" = 403 ] && ok "API: another workspace's list is refused" || fail "API cross-workspace"
[ "$(curl -s -o /dev/null -w '%{http_code}' "$B/api/v1/workspaces/$WS/mail-list")" = 401 ] && ok "API: needs a sign-in" || fail "API signed out"
[ "$(python3 "$P" cloud mail-list)" = "olga@example.com, mia@example.com, max@example.com" ] && ok "ukco cloud mail-list" || fail "plugin mail-list"
python3 "$P" cloud mail-list --json | python3 -c "import json,sys;d=json.load(sys.stdin);assert d['workspace']['id']==$WS and len(d['mail_list'])==3" && ok "ukco cloud mail-list --json" || fail "plugin mail-list json"
python3 "$P" config --set "notify_email=me@example.org, OLGA@example.com" >/dev/null
python3 "$P" cloud mail-list --recipients --json | python3 -c "
import json,sys;d=json.load(sys.stdin)
assert d['to']==['me@example.org','OLGA@example.com','mia@example.com','max@example.com'], d
assert d['note'] is None" && ok "--recipients: notify_email plus the cloud list, without duplicates" || fail "plugin recipients"
python3 "$P" cloud use personal >/dev/null
[ "$(python3 "$P" cloud mail-list)" = "mia@example.com" ] && ok "the list follows the workspace in use" || fail "plugin personal list"
python3 "$P" cloud use "$WS" >/dev/null
# offline: the same sign-in, for a server that does not answer
python3 -c "import json,sys;p=sys.argv[1];d=json.load(open(p));d={'http://127.0.0.1:9': list(d.values())[0]};json.dump(d,open(p,'w'))" "$UKCO_CREDENTIALS_FILE"
[ "$(UKCO_SERVER_URL=http://127.0.0.1:9 python3 "$P" cloud mail-list --recipients 2>/dev/null)" = "me@example.org, OLGA@example.com" ] && ok "--recipients offline: notify_email only" || fail "plugin offline"
UKCO_SERVER_URL=http://127.0.0.1:9 python3 "$P" cloud mail-list >/dev/null 2>&1 && fail "mail-list offline succeeded" || ok "mail-list without --recipients fails offline"
dev signedout
python3 "$P" config --set notify_email=solo@example.org >/dev/null
[ "$(python3 "$P" cloud mail-list --recipients 2>/dev/null)" = "solo@example.org" ] && ok "--recipients signed out: notify_email only" || fail "plugin signed out"
{ python3 "$P" cloud mail-list 2>&1 || true; } | grep -q "ukco login" && ok "mail-list signed out says to sign in" || fail "plugin signed out message"

# ---- leaving or being removed takes you off the list
[ "$(post adam /workspace?/remove "id=$(uid max)")" = 200 ] && [ -z "$(role_of max)" ] && ok "an admin removes a member" || fail "admin removes member"
! on_list max && ok "a removed member leaves the mail list" || fail "removed still on list"
[ "$(post mia /workspace?/leave '')" = 303 ] && ! on_list mia && ok "a member who leaves is off the mail list" || fail "left still on list"
[ "$(post olga /workspace?/remove "id=$(uid adam)")" = 200 ] && [ -z "$(role_of adam)" ] && ok "the owner removes an admin" || fail "owner removes admin"
curl -s -H "Authorization: Bearer $MIA" -H "X-Ukco-Workspace: $WS" -o /dev/null -w '%{http_code}' "$B/api/v1/workspaces/current/mail-list" | grep -q 403 && ok "API: a former member is refused" || fail "API former member"

# ---- site administrators do not check out on /pricing
sql "UPDATE users SET is_admin = 1 WHERE email = 'zed@example.com'" >/dev/null
get zed /pricing >/dev/null
grep -q 'You are an administrator: set your plan on the <a href="/account?tab=admin">Account page</a>' "$T/out.html" && ! grep -q 'action="?/checkout"' "$T/out.html" && ok "pricing: an administrator sees the note, no checkout buttons" || fail "admin pricing page"
[ "$(post zed /pricing?/checkout plan=pro)" = 400 ] && grep -q "You are an administrator: set your plan on the Account page." "$T/out.html" && ok "pricing: checkout refused for an administrator (400)" || fail "admin checkout"
get olga /pricing >/dev/null; grep -q 'action="?/checkout"' "$T/out.html" && ! grep -q "You are an administrator" "$T/out.html" && ok "pricing: others still see the checkout buttons" || fail "pricing non-admin"
echo "all passed"
