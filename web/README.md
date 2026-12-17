# ukcompany.vafaill.co.uk: cloud knowledge for the uk-company plugin

A small SvelteKit site where users of the [uk-company Claude Code plugin](../README.md) create an account, buy a
storage plan with Stripe, connect the plugin from the browser, and browse and search their company knowledge.

| Plan | Price | Cloud storage | Companies | People (seats) |
|---|---|---|---|---|
| Free | £0 | none: the plugin keeps knowledge on the user's computer | – | 1 |
| Starter | £5 a month | 25 MB | 1 | 3 |
| Pro | £15 a month | 500 MB | 10 | 10 |

Limits, seats and price labels are in [`src/lib/plans.js`](src/lib/plans.js), the single source of truth. The amount charged comes from the Stripe price
IDs in the environment.

The design is Material 3 Expressive (tokens and styles in [`src/lib/app.css`](src/lib/app.css), primary `#354656`,
self-hosted Google Sans Flex, light and dark schemes) with a navigation rail on wide screens and a bottom bar on
phones. Shared components are in [`src/lib/ui/`](src/lib/ui) (Button, Card, Chip, Dialog, Menu, Meter, Snackbar, ...)
and the knowledge browser panes in [`src/lib/kb/`](src/lib/kb). The footer follows the GOV.UK layout in our own style.
It deliberately does **not** use the GOV.UK logo, crown, black header or the Transport font, and every page says it is
not a government service.


**Colour and layout.** The colour roles are HCT tonal palettes generated from `#354656` with
material-color-utilities (the generator is not a dependency; the values are in `app.css`). Each part of the site has
its own tonal accent, used for its header band, icon tiles, tabs and its navigation indicator: Home slate, Knowledge
blue (hue 262), Drive teal (190, also the tertiary role), Workspace violet (305), Account copper (48), Admin
grey-blue. Companies are always blue and Drive folders teal. Status colours: success green, warning amber (deadlines
in 14 days or less), error UK red `#c8102e` (overdue, errors and destructive buttons only), info slate. Every page
starts with one header band (`PageHeader.svelte`: title, one-line purpose, at most one filled button); long pages are
split into tabs that are links (`?tab=`, `Tabs.svelte`), so they work without JavaScript, and row actions sit in
overflow menus (`RowMenu.svelte`, form posts). All 126 text/background pairs (light and dark) were measured at WCAG AA
or better. The lowest is 4.98:1 (an area accent on its own container, used for icons and chips); body text on cards
is about 7:1, accent text on a header band 5.8:1 or more, and white on the UK red button 5.88:1.

## How it fits together

- **Accounts:** email and password (scrypt), session cookie. Every account starts on Free.
- **Plugin sign-in:** a device flow. `ukco login` calls `POST /api/v1/auth/device/start`, opens
  `/device?code=XXXX-XXXX` in the browser, and polls `POST /api/v1/auth/device/token` until the signed-in user
  approves. The plugin gets a revocable token (listed on `/account`).
- **Workspaces** (`src/lib/server/workspace.js`): every user owns one personal workspace (created at sign-up, and for
  older accounts by the start-up migration in `db.js`, which also moves files from users to workspaces). Cloud files
  belong to a workspace; its plan is the owner's plan. Roles: `owner` (billing, plan, renaming, admins, deleting the cloud
  copy and Drive documents), `admin` (invites, removing members but not admins, the mail list; the owner promotes and
  demotes on `/workspace`) and `member` (read and push). The **mail list** (`workspace_mail_list`) holds the members who
  get the plugin's emails; the owner and admins change anyone, a member only themselves; leaving or being removed takes
  you off it. The owner is put on it once by the 0.11.0 migration (`user_version` 2) and when a workspace is created. `/workspace` lists members and pending invites; invites are single-use links
  (`/invite/<token>`, 7 days; only a SHA-256 hash of the token is stored, so the link is shown once when it is made) and the seat limit is checked when an invite is created (pending invites count) and
  accepted. The owner can rename the workspace (default "<owner email>'s workspace"). After a downgrade members stay, new invites are refused and knowledge stays readable. The workspace shown on
  the website is in the `ukco_ws` cookie (checked against membership on every request; anything else falls back to the
  personal workspace).
- **Storage API** (Bearer token). Each request acts on the workspace in the `X-Ukco-Workspace: <id>` header (the
  user must be a member, else `403 not_a_member`), or on the user's personal workspace without it, which is what
  plugins before 0.9.0 do:
  - `GET /api/v1/me`: workspace, plan (the workspace's), limits, usage
  - `GET /api/v1/workspaces`: the workspaces the user belongs to
  - `GET /api/v1/workspaces/:id/mail-list` (`:id` or `current`): `{ workspace, mail_list: [emails] }`, any member
  - `GET /api/v1/companies`, `GET /api/v1/companies/:company/files`
  - `GET | PUT | DELETE /api/v1/companies/:company/files/:path`. `PUT` takes the raw file and
    `X-Base-Version: <version last seen>` (0 for a new file). A mismatch is `409 conflict`, so a newer cloud copy
    is never overwritten. Plan limits answer `402` with `plan_required`, `company_limit` or `storage_limit`.
- **UK Company Drive** (`src/lib/server/drive.js`, `/drive`): per-workspace document storage (letters, receipts,
  statements; PDFs, images, spreadsheets). Quotas are `driveBytes` in `plans.js` (Free 0, Starter 1 GB, Pro 10 GB;
  100 MB per document). Documents are files at `DRIVE_DIR/<workspace id>/<random id>` (default `drive/` next to the
  database; dirs 750, files 640); names, folders, size, type, SHA-256 and uploader are in `drive_files` /
  `drive_folders`. A user-supplied name is never a path. Uploads are streamed to disk and stop as soon as they pass
  the size limit or the plan's storage (the rest of the body is read and dropped, so the client gets a clean
  `413`/`402`). Top folders: General plus the workspace's companies (within the plan's company limit); suggested
  subfolders per company. Owners and members upload, rename and move; only owners delete. Over quota (e.g. after a
  downgrade) documents stay readable, downloadable and deletable; uploads are refused (`drive_full`,
  `drive_plan_required`). Downloads: `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox`,
  RFC 5987 file names; only PDFs and PNG/JPEG/GIF/WebP whose first bytes match are ever `inline` (and framable by
  this site), everything else (SVG and HTML included) is an attachment. The website's upload endpoint
  (`POST /drive/upload`) needs a same-origin `Origin` and `X-Ukco-Upload: 1`. Deleting a workspace's cloud data
  deletes its Drive.
  - `GET /api/v1/drive` (usage and top folders; `?path=<company>/<folder>` lists a folder, `?q=` searches names)
  - `POST /api/v1/drive/files?path=<company>/<folder>&name=<name>[&replace=1]` (raw body)
  - `GET | PATCH | DELETE /api/v1/drive/files/:id` (`?meta=1` for JSON; PATCH `{name, path}`; DELETE owner only)
  - `POST /api/v1/drive/folders` `{path}`, `DELETE /api/v1/drive/folders?path=` (owner only)
- **Billing:** Stripe Checkout (subscription mode) and the Stripe customer portal. `POST /api/stripe/webhook` keeps
  the plan in step with the subscription (`checkout.session.completed`, `customer.subscription.*`).
- **Administrators and complimentary plans** (`src/lib/server/admin.js`, `/admin`): a user with `users.is_admin = 1`
  can give anyone a plan without payment (`users.plan_override`: `free`, `starter`, `pro` or NULL). The effective plan
  is the override when set, otherwise the Stripe plan (`users.plan`, which only webhooks change; they never touch the
  override, so a complimentary plan survives subscription events). It sets limits, seats, storage, the workspace plan
  and `/api/v1/me`. `/admin` lists users and sets overrides; administrators can also set their own on `/account`
  (`/pricing` hides checkout for them and its `checkout` action refuses them with a 400).
  Everyone else gets a 404 for `/admin` and its actions. Each change is logged to stdout and kept in `admin_audit`.
  Administrators are set **only in the database**; there is no page or API for it:

  ```bash
  sudo -u ukcompany sqlite3 /var/lib/ukcompany/ukcompany.sqlite "UPDATE users SET is_admin = 1 WHERE email = 'you@example.com';"
  # remove: ... SET is_admin = 0 ...   (takes effect on the next request)
  ```
- **Knowledge browser:** `/knowledge` (companies and search), `/knowledge/:company`, `/knowledge/:company/:path`
  (Markdown rendered with raw HTML escaped, CSV as a table, JSON pretty-printed), `/download/...`. The renderer
  (`src/lib/markdown.js`, `src/lib/viewer.js`, `FileView.svelte`, `FileTable.svelte`) is shared with `/local`.
- **Knowledge on this computer:** `/local` (no sign-in) reads `#port=…&token=…` from the fragment, keeps it in
  `sessionStorage` and fetches from `ukco local` on `http://127.0.0.1:<port>` in the browser. Nothing goes through this
  server. For development run the bridge with `UKCO_DEV=1 UKCO_SERVER_URL=http://localhost:4173` so it accepts the
  `http://localhost` origin and opens the local site.
- **Bot check:** [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/) on `/sign-in` and
  `/create-account`. The widget (`src/lib/Turnstile.svelte`) loads Cloudflare's script only on those pages and adds
  `cf-turnstile-response` to the form; the form action checks it with Siteverify (`src/lib/server/turnstile.js`),
  including the action (`login` / `signup`) and the hostname. Env: `PUBLIC_TURNSTILE_SITE_KEY` (shown in the page,
  read at runtime) and `TURNSTILE_SECRET_KEY`. Without the secret the check is skipped with a warning in the log,
  so `npm run dev` and `npm test` need no keys. `TURNSTILE_HOSTNAMES` overrides the expected hostname (default: the
  host of `ORIGIN`). For local tests use Cloudflare's
  [test keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/): site key
  `1x00000000000000000000AA` with secret `1x0000000000000000000000000000000AA` (always passes) or
  `2x0000000000000000000000000000000AA` (always fails).
- **Storage:** one SQLite file via Node's built-in `node:sqlite` (Node 22.13 or later), no native modules.

## Run locally

```bash
npm install
npm run dev                  # http://localhost:5173 (payments disabled without Stripe keys)
npm run build && npm test    # builds, then runs tests/e2e-plugin.sh against the build and the plugin's ukco.py
                             # (migration, sync, workspaces, `cloud use`, and tests/local-bridge.py for `ukco local`)
```

Point the plugin at a local server with `UKCO_SERVER_URL=http://localhost:5173 python3 ../scripts/ukco.py login`.

## Deploy

What the owner needs to do once:

1. **DNS:** an `A` record for `ukcompany.vafaill.co.uk` pointing at the server.
2. **Stripe** (live mode):
   - Create a product "uk-company cloud" with two recurring monthly GBP prices: Starter £5 and Pro £15. Copy the
     price IDs.
   - Developers > Webhooks: add `https://ukcompany.vafaill.co.uk/api/stripe/webhook` with the events
     `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated` and
     `customer.subscription.deleted`. Copy the signing secret.
   - Settings > Billing > Customer portal: turn it on and allow switching between the two prices and cancelling.
     Charge upgrades at once with prorations (`always_invoice`), as the [Terms](src/routes/terms/+page.svelte) say.
     If the Stripe account also serves other products, create a separate portal configuration for this site and put
     its ID (`bpc_...`) in `STRIPE_PORTAL_CONFIGURATION`. Otherwise leave it empty and the default portal is used.
3. **Server** (Node 22.13+ and Caddy):
   ```bash
   sudo useradd --system ukcompany && sudo mkdir -p /var/lib/ukcompany && sudo chown ukcompany /var/lib/ukcompany
   sudo git clone https://github.com/kahlery/uk-company-plugin /opt/ukcompany
   sudo git config --global --add safe.directory /opt/ukcompany   # lets root run git pull in the checkout
   cd /opt/ukcompany/web && npm ci && npm run build
   sudo cp .env.example /etc/ukcompany.env && sudo chmod 600 /etc/ukcompany.env   # fill in the Stripe and Turnstile values
   sudo cp deploy/ukcompany.service /etc/systemd/system/ && sudo systemctl enable --now ukcompany
   ```
   Keep `HOST=127.0.0.1` in `/etc/ukcompany.env`, so the app is only reachable through Caddy.

   **Caddy:** do not copy `deploy/Caddyfile` over `/etc/caddy/Caddyfile` if the server already runs Caddy for other
   sites. Add the block as its own site file and import it from the main Caddyfile:
   ```bash
   sudo mkdir -p /etc/caddy/sites
   sudo cp deploy/Caddyfile /etc/caddy/sites/ukcompany.caddy
   # once, if the main Caddyfile does not import the folder yet:
   echo 'import /etc/caddy/sites/*.caddy' | sudo tee -a /etc/caddy/Caddyfile
   sudo caddy validate --config /etc/caddy/Caddyfile
   sudo systemctl reload caddy   # the HTTPS certificate is automatic
   ```
   On a server with no other Caddy sites, `deploy/Caddyfile` can be used as the whole `/etc/caddy/Caddyfile`.

   To update later: `cd /opt/ukcompany && sudo git pull && cd web && sudo npm ci && sudo npm run build && sudo systemctl restart ukcompany`.
4. Back up `/var/lib/ukcompany/ukcompany.sqlite` (for example `sqlite3 ... ".backup ..."` nightly) and the Drive
   documents in `/var/lib/ukcompany/drive/`.

Test a payment end to end with Stripe test keys and card `4242 4242 4242 4242` before switching to live keys.
