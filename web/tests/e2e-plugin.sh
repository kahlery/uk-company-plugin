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
DATABASE_PATH=$T/db.sqlite PORT=$PORT ORIGIN=$B node build >"$T/server.log" 2>&1 &
SRV=$!
trap 'kill $SRV 2>/dev/null; rm -rf "$T"' EXIT
for _ in $(seq 50); do curl -sf "$B/api/v1/health" >/dev/null && break; sleep 0.2; done

fail() { echo "FAIL: $*"; exit 1; }
ok() { echo "ok - $*"; }
dev() { export UKCO_HOME=$T/$1 UKCO_CREDENTIALS_FILE=$T/$1/credentials.json; mkdir -p "$UKCO_HOME"; }
set_plan() { node -e "const {DatabaseSync}=require('node:sqlite');new DatabaseSync('$T/db.sqlite').prepare('UPDATE users SET plan=?').run('$1')" 2>/dev/null; }

curl -s -c "$T/jar" -b "$T/jar" -o /dev/null -H "Origin: $B" -H "Accept: text/html" \
  -d "email=e2e@example.com&password=correcthorse1" "$B/create-account"
login() { # $1 = device name
  dev "$1"
  python3 "$P" login --start --name "$1" >"$T/login.txt"
  local code; code=$(grep -o '[A-Z]\{4\}-[A-Z]\{4\}' "$T/login.txt" | head -1)
  curl -s -b "$T/jar" -o /dev/null -H "Origin: $B" -H "Accept: text/html" -d "code=$code&decision=approve" "$B/device"
  python3 "$P" login --wait --timeout 30 >/dev/null
}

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

for u in /knowledge /knowledge/acme-ltd /knowledge/acme-ltd/knowledge/INDEX.md "/knowledge?q=d1" /account; do
  [ "$(curl -s -b "$T/jar" -o /dev/null -w '%{http_code}' "$B$u")" = 200 ] || fail "$u"
done
ok "knowledge pages"
curl -s -b "$T/jar" "$B/knowledge/acme-ltd/knowledge/INDEX.md" | grep -q "from d1" && ok "file view shows content" || fail "file view shows content"
[ "$(curl -s -o /dev/null -w '%{http_code}' "$B/knowledge/acme-ltd")" = 303 ] && ok "signed out is redirected" || fail "signed out is redirected"

python3 "$P" logout >/dev/null
python3 "$P" cloud sync --quiet && ok "quiet sync when signed out" || fail "quiet sync when signed out"
dev d1
python3 "$P" whoami | grep -q "Signed in" && ok "d1 still signed in after d2 logout" || fail "d1 still signed in after d2 logout"
echo "all passed"
