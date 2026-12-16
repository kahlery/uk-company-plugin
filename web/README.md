# ukcompany.vafaill.co.uk: cloud knowledge for the uk-company plugin

A small SvelteKit site where users of the [uk-company Claude Code plugin](../README.md) create an account, buy a
storage plan with Stripe, connect the plugin from the browser, and browse and search their company knowledge.

| Plan | Price | Cloud storage | Companies |
|---|---|---|---|
| Free | £0 | none: the plugin keeps knowledge on the user's computer | – |
| Starter | £5 a month | 25 MB | 1 |
| Pro | £15 a month | 500 MB | 10 |

Limits and price labels are in [`src/lib/plans.js`](src/lib/plans.js). The amount charged comes from the Stripe price
IDs in the environment.

The design follows [GOV.UK Design System](https://design-system.service.gov.uk/) patterns (type scale, buttons,
focus states, error summary, summary list, panel) with our own colours and Arial. It deliberately does **not** use
the GOV.UK logo, crown, black header or the Transport font, which are only for government services, and every
page says it is not a government service.

## How it fits together

- **Accounts:** email and password (scrypt), session cookie. Every account starts on Free.
- **Plugin sign-in:** a device flow. `ukco login` calls `POST /api/v1/auth/device/start`, opens
  `/device?code=XXXX-XXXX` in the browser, and polls `POST /api/v1/auth/device/token` until the signed-in user
  approves. The plugin gets a revocable token (listed on `/account`).
- **Storage API** (Bearer token):
  - `GET /api/v1/me`: plan, limits, usage
  - `GET /api/v1/companies`, `GET /api/v1/companies/:company/files`
  - `GET | PUT | DELETE /api/v1/companies/:company/files/:path`. `PUT` takes the raw file and
    `X-Base-Version: <version last seen>` (0 for a new file). A mismatch is `409 conflict`, so a newer cloud copy
    is never overwritten. Plan limits answer `402` with `plan_required`, `company_limit` or `storage_limit`.
- **Billing:** Stripe Checkout (subscription mode) and the Stripe customer portal. `POST /api/stripe/webhook` keeps
  the plan in step with the subscription (`checkout.session.completed`, `customer.subscription.*`).
- **Knowledge browser:** `/knowledge` (companies and search), `/knowledge/:company`, `/knowledge/:company/:path`
  (Markdown rendered with raw HTML escaped, CSV as a table, JSON pretty-printed), `/download/...`.
- **Storage:** one SQLite file via Node's built-in `node:sqlite` (Node 22.13 or later), no native modules.

## Run locally

```bash
npm install
npm run dev                  # http://localhost:5173 (payments disabled without Stripe keys)
npm run build && npm test    # builds, then runs tests/e2e-plugin.sh against the build and the plugin's ukco.py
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
3. **Server** (Node 22.13+ and Caddy):
   ```bash
   sudo useradd --system ukcompany && sudo mkdir -p /var/lib/ukcompany && sudo chown ukcompany /var/lib/ukcompany
   sudo git clone https://github.com/kahlery/uk-company-plugin /opt/ukcompany
   cd /opt/ukcompany/web && npm ci && npm run build
   sudo cp .env.example /etc/ukcompany.env && sudo chmod 600 /etc/ukcompany.env   # fill in the Stripe values
   sudo cp deploy/ukcompany.service /etc/systemd/system/ && sudo systemctl enable --now ukcompany
   sudo cp deploy/Caddyfile /etc/caddy/Caddyfile && sudo systemctl reload caddy   # HTTPS certificate is automatic
   ```
4. Back up `/var/lib/ukcompany/ukcompany.sqlite` (for example `sqlite3 ... ".backup ..."` nightly).

Test a payment end to end with Stripe test keys and card `4242 4242 4242 4242` before switching to live keys.
