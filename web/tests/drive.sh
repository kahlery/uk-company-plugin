#!/usr/bin/env bash
# UK Company Drive: website, API and `ukco drive` against a local build.
#   npm run build && bash tests/drive.sh
set -euo pipefail
cd "$(dirname "$0")/.."
PORT=${PORT:-3123}
PORT=$((PORT + 3))
B=http://localhost:$PORT
P="$(cd .. && pwd)/scripts/ukco.py"
T=$(mktemp -d)
export DATABASE_PATH=$T/db.sqlite UKCO_SERVER_URL=$B UKCO_NO_BROWSER=1
unset UKCO_DEV UKCO_COMPANY
D=$T/drive
MB=$((1024 * 1024))
fail() { echo "FAIL: $*"; [ -f "$T/server.log" ] && tail -20 "$T/server.log"; exit 1; }
ok() { echo "ok - $*"; }
sql() { node -e "const {DatabaseSync}=require('node:sqlite');const r=new DatabaseSync(process.argv[1]).prepare(process.argv[2]).all(...process.argv.slice(3));console.log(r.map(x=>Object.values(x).join('|')).join('\n'))" "$DATABASE_PATH" "$@" 2>/dev/null; }

# Uploads up to 100 MB: the same BODY_SIZE_LIMIT as /etc/ukcompany.env on the server.
BODY_SIZE_LIMIT=101M DATABASE_PATH=$DATABASE_PATH PORT=$PORT ORIGIN=$B node build >"$T/server.log" 2>&1 &
SRV=$!
trap 'kill $SRV 2>/dev/null; rm -rf "$T"' EXIT
for _ in $(seq 50); do curl -sf "$B/api/v1/health" >/dev/null && break; sleep 0.2; done

signup() { curl -s -c "$T/$1.jar" -b "$T/$1.jar" -o /dev/null -H "Origin: $B" -H "Accept: text/html" -d "email=$1@example.com&password=correcthorse1" "$B/create-account"; }
set_plan() { sql "UPDATE users SET plan=? WHERE email=?" "$1" "$2@example.com" >/dev/null; }
post() { curl -s -c "$T/$1.jar" -b "$T/$1.jar" -o "$T/out.html" -w '%{http_code}' -H "Origin: $B" -H "Accept: text/html" -d "$3" "$B$2"; }
get() { curl -s -c "$T/$1.jar" -b "$T/$1.jar" -o "$T/out.html" -w '%{http_code}' "$B$2"; }
# web upload: $1 user, $2 file, $3 location (company/folder), $4 name; prints status, body in $T/up.json
up() { curl -s -b "$T/$1.jar" -o "$T/up.json" -w '%{http_code}' -H "Origin: $B" -H "X-Ukco-Upload: 1" --data-binary "@$2" "$B/drive/upload?in=$(enc "$3")&name=$(enc "$4")"; }
enc() { python3 -c 'import sys,urllib.parse;print(urllib.parse.quote(sys.argv[1],safe=""))' "$1"; }
jget() { python3 -c 'import sys,json;d=json.load(open(sys.argv[1]));[d:=d[k] for k in sys.argv[2:]];print(d)' "$T/up.json" "$@"; }
hdr() { curl -s -D - -o /dev/null -b "$T/$1.jar" "$B$2" | tr -d '\r'; }
leftovers() { find "$D" -name '.up-*' 2>/dev/null | wc -l | tr -d ' '; }

for u in olive mike ollie; do signup $u; done
WS=$(sql "SELECT id FROM workspaces WHERE owner_id = (SELECT id FROM users WHERE email = 'olive@example.com')")

# sample documents
printf '%%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 144]>>endobj\ntrailer<</Root 1 0 R>>\n%%%%EOF\n' >"$T/letter.pdf"
python3 -c 'import zlib,struct,sys
def c(t,d): return struct.pack(">I",len(d))+t+d+struct.pack(">I",zlib.crc32(t+d))
raw=b"".join(b"\0"+b"\xc8\x10\x2e"*4 for _ in range(4))
open(sys.argv[1],"wb").write(b"\x89PNG\r\n\x1a\n"+c(b"IHDR",struct.pack(">IIBBBBB",4,4,8,2,0,0,0))+c(b"IDAT",zlib.compress(raw))+c(b"IEND",b""))' "$T/receipt.png"
printf '<html><script>alert(1)</script></html>' >"$T/evil.html"
printf '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>' >"$T/evil.svg"
printf '<html>not really a pdf</html>' >"$T/fake.pdf"
printf 'date,amount\n2026-01-01,12.50\n' >"$T/bank.csv"

# ---------------------------------------------------------------- Free plan
[ "$(get olive /drive)" = 200 ] && grep -q "UK Company Drive comes with Starter and Pro" "$T/out.html" && grep -q "never uploaded" "$T/out.html" \
  && ok "Free: the Drive page shows the upgrade panel" || fail "free panel"
[ "$(up olive "$T/letter.pdf" general letter.pdf)" = 402 ] && grep -q drive_plan_required "$T/up.json" && ok "Free: upload refused" || fail "free upload"
[ "$(curl -s -o /dev/null -w '%{http_code}' "$B/drive")" = 303 ] && ok "signed out: /drive redirects to sign-in" || fail "signed out /drive"
[ "$(curl -s -o /dev/null -w '%{http_code}' "$B/drive/file/AAAAAAAAAAAAAAAAAAAAAA")" = 401 ] && ok "signed out: no downloads" || fail "signed out download"

# An administrator's complimentary plan (plan_override) is the effective plan, Drive included.
sql "UPDATE users SET plan_override = 'pro' WHERE email = 'olive@example.com'" >/dev/null
[ "$(get olive /drive)" = 200 ] && grep -q "of 10 GB" "$T/out.html" && ok "complimentary Pro plan gets the 10 GB Drive" || fail "plan_override"
sql "UPDATE users SET plan_override = NULL WHERE email = 'olive@example.com'" >/dev/null
set_plan starter olive
# ---------------------------------------------------------------- upload, list, download
[ "$(up olive "$T/letter.pdf" general "HMRC letter.pdf")" = 201 ] && ok "upload a PDF to General" || fail "upload pdf"
PDF=$(jget file id)
[ "$(jget file mime)" = application/pdf ] && [ "$(jget file sha256)" = "$(shasum -a 256 "$T/letter.pdf" | cut -d' ' -f1)" ] && ok "type from extension + magic bytes; SHA-256 computed" || fail "pdf meta"
[ -f "$D/$WS/$PDF" ] && cmp -s "$D/$WS/$PDF" "$T/letter.pdf" && ok "stored on disk under <workspace id>/<random id>" || fail "on disk"
[ "$(stat -f %Lp "$D/$WS" 2>/dev/null || stat -c %a "$D/$WS")" = 750 ] && [ "$(stat -f %Lp "$D/$WS/$PDF" 2>/dev/null || stat -c %a "$D/$WS/$PDF")" = 640 ] && ok "drive dir 750, files 640" || fail "modes"
[ "$(curl -s -b "$T/olive.jar" -o /dev/null -w '%{http_code}' -H "X-Ukco-Upload: 1" --data-binary @"$T/letter.pdf" "$B/drive/upload?in=general&name=x.pdf")" = 403 ] \
  && [ "$(curl -s -b "$T/olive.jar" -o /dev/null -w '%{http_code}' -H "Origin: https://evil.example" -H "X-Ukco-Upload: 1" --data-binary @"$T/letter.pdf" "$B/drive/upload?in=general&name=x.pdf")" = 403 ] \
  && [ "$(curl -s -b "$T/olive.jar" -o /dev/null -w '%{http_code}' -H "Origin: $B" --data-binary @"$T/letter.pdf" "$B/drive/upload?in=general&name=x.pdf")" = 403 ] \
  && ok "upload needs a same-origin Origin and the custom header (CSRF)" || fail "csrf"
[ "$(up olive "$T/receipt.png" general "receipt.png")" = 201 ] && PNG=$(jget file id) && [ "$(jget file mime)" = image/png ] && ok "upload an image" || fail "png"
[ "$(up olive "$T/letter.pdf" general "HMRC letter.pdf")" = 201 ] && [ "$(jget file name)" = "HMRC letter (2).pdf" ] && DUP=$(jget file id) && ok "same name gets \" (2)\"" || fail "dup name"
[ "$(up olive "$T/letter.pdf" general "../../etc/passwd")" = 201 ] && [ "$(jget file name)" = "..-..-etc-passwd" ] && [ -f "$D/$WS/$(jget file id)" ] && [ ! -e "$T/etc" ] \
  && ok "a name with ../ is only a label, never a path" || fail "traversal name"
TRAV=$(jget file id)
[ "$(get olive /drive)" = 200 ] && grep -q "HMRC letter.pdf" "$T/out.html" && grep -q "Recent documents" "$T/out.html" && ok "Drive root lists recent documents" || fail "root"
[ "$(get olive '/drive?in=general')" = 200 ] && grep -q "receipt.png" "$T/out.html" && ok "General folder lists its documents" || fail "general"
[ "$(get olive '/drive?in=general/nope')" = 404 ] && [ "$(get olive '/drive?in=../etc')" = 404 ] && ok "unknown or malformed folders are 404" || fail "bad folder 404"
[ "$(get olive '/drive?q=receipt')" = 200 ] && grep -q "receipt.png" "$T/out.html" && ! grep -q "HMRC letter (2)" "$T/out.html" && ok "search by name" || fail "search"
[ "$(get olive "/drive/view/$PDF")" = 200 ] && grep -q "<iframe" "$T/out.html" && ok "PDF page shows an inline preview" || fail "pdf view"
[ "$(get olive "/drive/view/$PNG")" = 200 ] && grep -q "<img" "$T/out.html" && ok "image page shows the image" || fail "png view"

# headers
h=$(hdr olive "/drive/file/$PDF")
echo "$h" | grep -qi '^content-disposition: attachment; filename="HMRC letter.pdf"; filename\*=UTF-8'"''"'HMRC%20letter.pdf' && echo "$h" | grep -qi '^x-content-type-options: nosniff' \
  && echo "$h" | grep -qi '^content-type: application/pdf' && ok "download: attachment, RFC 5987 name, nosniff" || fail "download headers: $h"
curl -s -b "$T/olive.jar" "$B/drive/file/$PDF" | cmp -s - "$T/letter.pdf" && ok "download returns the same bytes" || fail "download bytes"
h=$(hdr olive "/drive/file/$PDF?inline=1")
echo "$h" | grep -qi '^content-disposition: inline' && echo "$h" | grep -qi "^x-frame-options: SAMEORIGIN" && echo "$h" | grep -qi "^content-security-policy: sandbox;.*frame-ancestors 'self'" && ok "PDF preview: inline, sandboxed, framable by this site only" || fail "pdf inline: $h"
h=$(hdr olive "/drive/file/$PNG?inline=1")
echo "$h" | grep -qi '^content-disposition: inline' && echo "$h" | grep -qi '^content-security-policy: sandbox' && echo "$h" | grep -qi '^content-type: image/png' && ok "image preview: inline, CSP sandbox" || fail "png inline: $h"
for f in evil.html evil.svg fake.pdf; do
  [ "$(up olive "$T/$f" general "$f")" = 201 ] || fail "upload $f"
  id=$(jget file id)
  h=$(hdr olive "/drive/file/$id?inline=1")
  echo "$h" | grep -qi '^content-disposition: attachment' && echo "$h" | grep -qi '^content-type: application/octet-stream' && echo "$h" | grep -qi '^content-security-policy: sandbox' \
    || fail "$f must download as bytes: $h"
done
ok "HTML, SVG and a fake PDF are never shown inline (attachment, octet-stream, sandbox)"
[ "$(up olive "$T/bank.csv" general 'Bilanço “2025”; "x".csv')" = 201 ] && UNI=$(jget file id) || fail "unicode upload"
h=$(hdr olive "/drive/file/$UNI")
echo "$h" | grep -qi "filename=\"Bilan_o _2025_; _x_.csv\"; filename\*=UTF-8''Bilan%C3%A7o%20%E2%80%9C2025%E2%80%9D%3B%20%22x%22.csv" && echo "$h" | grep -qi '^content-disposition: attachment' \
  && ok "non-ASCII names: ASCII fallback + filename*" || fail "unicode disposition: $h"

# ---------------------------------------------------------------- folders, rename, move
[ "$(up olive "$T/letter.pdf" "acme-ltd/HMRC/2025" "CT600 notice.pdf")" = 201 ] && CT=$(jget file id) && ok "upload into a company folder creates its folders" || fail "company upload"
[ "$(sql "SELECT path FROM drive_folders WHERE workspace_id = ? AND company = 'acme-ltd' ORDER BY path" "$WS" | tr '\n' ,)" = "HMRC,HMRC/2025," ] && ok "parent folders recorded" || fail "parents"
[ "$(up olive "$T/letter.pdf" "beta-ltd" "x.pdf")" = 402 ] && grep -q company_limit "$T/up.json" && ok "Starter: one company folder (plus General)" || fail "company limit"
[ "$(get olive '/drive?in=acme-ltd')" = 200 ] && grep -q "Suggested folders" "$T/out.html" && grep -q "Companies House" "$T/out.html" && ok "company folder suggests default folders" || fail "suggested shown"
[ "$(post olive '/drive?/suggested' 'in=acme-ltd')" = 200 ] && [ "$(sql "SELECT COUNT(*) FROM drive_folders WHERE workspace_id = ? AND company = 'acme-ltd' AND path NOT LIKE '%/%'" "$WS")" = 8 ] && ok "add all suggested folders" || fail "suggested"
[ "$(post olive '/drive?/folder' 'in=acme-ltd/Bank&name=2026 statements')" = 200 ] && ok "create a subfolder" || fail "mkdir"
[ "$(post olive '/drive?/rename' "id=$PDF&name=HMRC letter (2).pdf")" = 409 ] && ok "rename onto an existing name is refused" || fail "rename clash"
[ "$(post olive '/drive?/rename' "id=$PDF&name=VAT reminder.pdf")" = 200 ] && [ "$(sql "SELECT name FROM drive_files WHERE id = ?" "$PDF")" = "VAT reminder.pdf" ] && ok "rename a document" || fail "rename"
[ "$(post olive '/drive?/move' "id=$PDF&to=acme-ltd/Bank/2026 statements")" = 200 ] && [ "$(sql "SELECT company || '|' || folder FROM drive_files WHERE id = ?" "$PDF")" = "acme-ltd|Bank/2026 statements" ] && ok "move a document" || fail "move"
[ "$(post olive '/drive?/rename' "in=acme-ltd/HMRC&name=HM Revenue")" = 200 ] && [ "$(sql "SELECT folder FROM drive_files WHERE id = ?" "$CT")" = "HM Revenue/2025" ] && ok "rename a folder moves what is in it" || fail "rename folder"
[ "$(post olive '/drive?/move' "in=acme-ltd/HM Revenue&to=acme-ltd/HM Revenue/2025")" = 400 ] && ok "a folder cannot move into itself" || fail "move into self"
[ "$(post olive '/drive?/move' "in=acme-ltd/HM Revenue&to=general")" = 200 ] && [ "$(sql "SELECT company || '|' || folder FROM drive_files WHERE id = ?" "$CT")" = "general|HM Revenue/2025" ] && ok "move a folder to another top folder" || fail "move folder"
[ -f "$D/$WS/$CT" ] && ok "renames and moves never touch the file on disk" || fail "disk after move"

# ---------------------------------------------------------------- members and outsiders
MIKE=$(sql "SELECT id FROM users WHERE email = 'mike@example.com'")
sql "INSERT INTO workspace_members (workspace_id, user_id, role, joined_at) VALUES (?, ?, 'member', 1)" "$WS" "$MIKE" >/dev/null
post mike /workspace?/switch "id=$WS" >/dev/null
[ "$(up mike "$T/receipt.png" "acme-ltd/Receipts" "Train ticket.png")" = 201 ] && MREC=$(jget file id) && ok "member uploads" || fail "member upload"
[ "$(post mike '/drive?/rename' "id=$MREC&name=Train to Leeds.png")" = 200 ] && ok "member renames" || fail "member rename"
[ "$(post mike '/drive?/move' "id=$MREC&to=general")" = 200 ] && ok "member moves" || fail "member move"
[ "$(post mike '/drive?/delete' "id=$MREC")" = 403 ] && [ -f "$D/$WS/$MREC" ] && ok "member cannot delete a document" || fail "member delete"
[ "$(post mike '/drive?/delete' "in=acme-ltd/Receipts")" = 403 ] && ok "member cannot delete a folder" || fail "member delete folder"
[ "$(get mike '/drive?in=general')" = 200 ] && grep -q "Only the owner, olive@example.com, can delete" "$T/out.html" && ok "members are told only the owner deletes" || fail "member note"
[ "$(curl -s -b "$T/ollie.jar" -b "ukco_ws=$WS" -o /dev/null -w '%{http_code}' "$B/drive/file/$PDF")" = 404 ] \
  && [ "$(curl -s -b "$T/ollie.jar" -b "ukco_ws=$WS" -o /dev/null -w '%{http_code}' "$B/drive/view/$PDF")" = 404 ] \
  && [ "$(curl -s -b "$T/ollie.jar" -b "ukco_ws=$WS" -o /dev/null -w '%{http_code}' "$B/drive?in=acme-ltd")" = 404 ] && ok "outsider (forged workspace cookie): no documents, pages or folders" || fail "outsider web"
set_plan starter ollie
[ "$(post ollie '/drive?/delete' "id=$PDF")" = 404 ] && [ "$(post ollie '/drive?/rename' "id=$PDF&name=x.pdf")" = 404 ] && [ -f "$D/$WS/$PDF" ] && ok "outsider cannot rename or delete by id" || fail "outsider actions"

# ---------------------------------------------------------------- the plugin and the API
login() { # $1 = device dir, $2 = user who approves
  export UKCO_HOME=$T/$1 UKCO_CREDENTIALS_FILE=$T/$1/credentials.json; mkdir -p "$UKCO_HOME"
  python3 "$P" login --start --name "$1" >"$T/login.txt"
  local code; code=$(grep -o '[A-Z]\{4\}-[A-Z]\{4\}' "$T/login.txt" | head -1)
  curl -s -b "$T/$2.jar" -o /dev/null -H "Origin: $B" -H "Accept: text/html" -d "code=$code&decision=approve" "$B/device"
  python3 "$P" login --wait --timeout 30 >/dev/null
}
token_of() { python3 -c "import json,sys;print(list(json.load(open(sys.argv[1])).values())[0]['token'])" "$T/$1/credentials.json"; }
login dm mike; MTOK=$(token_of dm)
login dx ollie; XTOK=$(token_of dx)
login do olive; OTOK=$(token_of do)
# Content-Type: a body-less DELETE without one is refused by SvelteKit's form CSRF check before it reaches the Drive.
api() { curl -s -o "$T/api.json" -w '%{http_code}' -H "Authorization: Bearer $1" -H "Content-Type: application/json" "${@:2}"; }
[ "$(api "$XTOK" -H "X-Ukco-Workspace: $WS" "$B/api/v1/drive")" = 403 ] && [ "$(api "$XTOK" -H "X-Ukco-Workspace: $WS" "$B/api/v1/drive/files/$PDF")" = 403 ] \
  && [ "$(api "$XTOK" "$B/api/v1/drive/files/$PDF")" = 404 ] && [ "$(api "$XTOK" -X DELETE "$B/api/v1/drive/files/$PDF")" = 404 ] && ok "API: outsider gets 403 with the header, 404 in their own workspace" || fail "outsider API"
[ "$(api "$MTOK" -X DELETE -H "X-Ukco-Workspace: $WS" "$B/api/v1/drive/files/$PDF")" = 403 ] && grep -q owner_only "$T/api.json" && ok "API: member cannot delete" || fail "member API delete"
[ "$(api "$OTOK" "$B/api/v1/drive?path=general")" = 200 ] && grep -q '"receipt.png"' "$T/api.json" && ok "API: list a folder" || fail "API list"

python3 "$P" whoami | grep -q "UK Company Drive: .* of 1 GB" && ok "whoami shows the Drive" || fail "whoami drive"
python3 "$P" drive ls | grep -q "UK Company Drive (Starter plan)" && ok "ukco drive ls (usage + top folders)" || fail "drive ls"
python3 "$P" drive put "$T/letter.pdf" --company general --folder "Letters/2026" --name "Companies House reminder.pdf" | grep -q "Uploaded to UK Company Drive: general/Letters/2026/Companies House reminder.pdf" \
  && ok "ukco drive put --company --folder --name" || fail "drive put"
python3 "$P" drive ls general/Letters/2026 | grep -q "Companies House reminder.pdf" && ok "ukco drive ls <path>" || fail "drive ls path"
python3 "$P" drive get "general/Letters/2026/companies house reminder.pdf" --out "$T/got.pdf" >/dev/null && cmp -s "$T/got.pdf" "$T/letter.pdf" && ok "ukco drive get <path> (checksum verified)" || fail "drive get"
python3 "$P" drive get "general/Letters/2026/Companies House reminder.pdf" --out "$T/got.pdf" 2>/dev/null && fail "get overwrote a file" || ok "ukco drive get does not overwrite without --force"
CHR=$(sql "SELECT id FROM drive_files WHERE name = 'Companies House reminder.pdf'")
python3 "$P" drive get "$CHR" --out "$T/" --force >/dev/null && [ -f "$T/Companies House reminder.pdf" ] && ok "ukco drive get <id> --out <dir>" || fail "get by id"
python3 "$P" drive mkdir "acme-ltd/Payroll/P60s" | grep -q "acme-ltd/Payroll/P60s" && ok "ukco drive mkdir" || fail "mkdir"
export UKCO_HOME=$T/dm UKCO_CREDENTIALS_FILE=$T/dm/credentials.json
python3 "$P" cloud use "$WS" >/dev/null
python3 "$P" drive put "$T/bank.csv" --company acme-ltd --folder Bank | grep -q "acme-ltd/Bank/bank.csv" && ok "member's plugin puts into the shared Drive" || fail "member put"
{ python3 "$P" drive rm "$CHR" 2>&1 || true; } | grep -q "Only the workspace owner" && ok "member's plugin cannot rm" || fail "member rm"
export UKCO_HOME=$T/do UKCO_CREDENTIALS_FILE=$T/do/credentials.json
python3 "$P" drive rm "$CHR" | grep -q "Deleted general/Letters/2026/Companies House reminder.pdf" && [ ! -f "$D/$WS/$CHR" ] && ok "ukco drive rm deletes the document and its data" || fail "drive rm"
[ "$(api "$OTOK" -X PATCH -H 'Content-Type: application/json' -d '{"name":"Renamed.png","path":"acme-ltd/Receipts"}' "$B/api/v1/drive/files/$PNG")" = 200 ] && grep -q '"Renamed.png"' "$T/api.json" && ok "API: rename + move" || fail "API patch"

# ---------------------------------------------------------------- size and storage limits, while streaming
mkbig() { rm -f "$2"; mkfile -n "$1" "$2" 2>/dev/null || truncate -s "$1" "$2"; }
mkbig $((100 * MB + 1)) "$T/big.bin"
before=$(sql "SELECT COUNT(*) FROM drive_files")
[ "$(up olive "$T/big.bin" general big.bin)" = 413 ] && ok "over 100 MB: refused from Content-Length" || fail "413 declared: $(cat "$T/up.json")"
s=$(curl -s -b "$T/olive.jar" -o "$T/up.json" -w '%{http_code}' -H "Origin: $B" -H "X-Ukco-Upload: 1" -H "Transfer-Encoding: chunked" --data-binary "@$T/big.bin" "$B/drive/upload?in=general&name=big.bin" || true)
[ "$s" = 413 ] && [ "$(leftovers)" = 0 ] && [ "$(sql "SELECT COUNT(*) FROM drive_files")" = "$before" ] && ok "over 100 MB, chunked: stopped while streaming, nothing kept ($s)" || fail "413 streaming: $s"
mkbig $((100 * MB)) "$T/big.bin"
python3 "$P" drive put "$T/big.bin" --company general --name "exactly-100MB.bin" | grep -q "100.0 MB" && ok "exactly 100 MB uploads (plugin, streamed)" || fail "100MB upload"
BIG=$(sql "SELECT id FROM drive_files WHERE name = 'exactly-100MB.bin'")
python3 "$P" drive rm "$BIG" >/dev/null
rm -f "$T/big.bin"
# Fill the Drive to 1 MB below the Starter limit with a placeholder row.
sql "INSERT INTO drive_files (id, workspace_id, company, folder, name, size, mime, sha256, uploaded_by, created_at, updated_at) VALUES ('fillerfillerfillerfill', ?, 'general', '', 'filler', ?, 'application/octet-stream', 'x', NULL, 1, 1)" "$WS" $((1024 * MB - MB)) >/dev/null
head -c $((2 * MB)) /dev/zero >"$T/two.bin"
[ "$(up olive "$T/two.bin" general two.bin)" = 402 ] && grep -q drive_storage_limit "$T/up.json" && ok "quota: refused from Content-Length" || fail "quota declared"
s=$(curl -s -b "$T/olive.jar" -o "$T/up.json" -w '%{http_code}' -H "Origin: $B" -H "X-Ukco-Upload: 1" -H "Transfer-Encoding: chunked" --data-binary "@$T/two.bin" "$B/drive/upload?in=general&name=two.bin" || true)
[ "$s" = 402 ] && grep -q drive_storage_limit "$T/up.json" && [ "$(leftovers)" = 0 ] && [ -z "$(sql "SELECT 1 FROM drive_files WHERE name = 'two.bin'")" ] && ok "quota: chunked upload stopped while streaming ($s)" || fail "quota streaming: $s"
[ "$(up olive "$T/letter.pdf" general small.pdf)" = 201 ] && ok "a small document still fits" || fail "small fits"
{ python3 "$P" drive put "$T/two.bin" --company general 2>&1 || true; } | grep -q "not enough Drive space" && ok "plugin: clear message when the Drive is full" || fail "plugin quota"

# ---------------------------------------------------------------- downgrade
sql "UPDATE drive_files SET size = ? WHERE id = 'fillerfillerfillerfill'" $((1100 * MB)) >/dev/null
[ "$(get olive /drive)" = 200 ] && grep -q "over its plan’s storage" "$T/out.html" && ok "over quota: notice" || fail "over notice"
[ "$(up olive "$T/letter.pdf" general more.pdf)" = 402 ] && grep -q drive_full "$T/up.json" && ok "over quota: uploads refused with a clear message" || fail "over upload"
[ "$(curl -s -b "$T/olive.jar" -o /dev/null -w '%{http_code}' "$B/drive/file/$CT")" = 200 ] && ok "over quota: documents still download" || fail "over download"
set_plan free olive
[ "$(get olive '/drive?in=general')" = 200 ] && grep -q "does not include UK Company Drive" "$T/out.html" && grep -q "evil.html" "$T/out.html" && ok "downgraded to Free: documents still listed" || fail "free list"
[ "$(curl -s -b "$T/olive.jar" -o /dev/null -w '%{http_code}' "$B/drive/file/$CT")" = 200 ] && ok "downgraded to Free: documents still download" || fail "free download"
[ "$(up olive "$T/letter.pdf" general more.pdf)" = 402 ] && grep -q drive_plan_required "$T/up.json" && ok "downgraded to Free: uploads refused" || fail "free upload after"
{ python3 "$P" drive put "$T/letter.pdf" --company general >/dev/null 2>&1; echo $?; } | grep -q '^3$' && ok "plugin: exit code 3 when the plan has no Drive (skills skip quietly)" || fail "exit 3"
[ "$(post olive '/drive?/delete' "id=$DUP")" = 200 ] && [ ! -f "$D/$WS/$DUP" ] && ok "downgraded: owner still deletes" || fail "free delete"
[ "$(post olive '/drive?/delete' "in=general/HM Revenue")" = 200 ] && [ ! -f "$D/$WS/$CT" ] && ok "owner deletes a folder with its documents" || fail "delete folder"
set_plan starter olive

# ---------------------------------------------------------------- pages that mention the Drive
curl -s "$B/pricing" | grep -q "10 GB" && curl -s "$B/pricing" | grep -q "UK Company Drive" && ok "pricing shows Drive storage" || fail "pricing"
curl -s "$B/" | grep -q "1 GB" && ok "home plan cards show Drive storage" || fail "home"
curl -s "$B/terms" | grep -q "UK Company Drive" && curl -s "$B/privacy" | grep -q "UK Company Drive" && ok "terms and privacy mention the Drive" || fail "terms/privacy"
[ "$(get olive /dashboard)" = 200 ] && grep -q "Drive" "$T/out.html" && [ "$(get olive /account)" = 200 ] && grep -q "Drive" "$T/out.html" && ok "dashboard and account show Drive usage" || fail "dashboard/account"

# ---------------------------------------------------------------- deleting the workspace's data deletes the Drive
[ "$(post olive /workspace?/deleteData confirm=yes)" = 200 ] && [ "$(sql "SELECT COUNT(*) FROM drive_files WHERE workspace_id = ?" "$WS")" = 0 ] \
  && [ "$(sql "SELECT COUNT(*) FROM drive_folders WHERE workspace_id = ?" "$WS")" = 0 ] && [ ! -d "$D/$WS" ] && ok "deleting the workspace's cloud data deletes its Drive" || fail "delete data"
grep -qi "error" "$T/server.log" && { grep -i error "$T/server.log" | head -5; fail "server logged errors"; }
echo "drive: all passed"
