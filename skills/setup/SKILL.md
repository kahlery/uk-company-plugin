---
name: setup
description: Set up or update a UK limited company - build the profile, deadlines, calendar, weekly update and mail-watch. Use when the user first installs the plugin, mentions a new company, gives a company number, or says their VAT/PAYE/year-end details changed.
---

# UK company setup

All tooling lives in one stdlib-only Python CLI:

```bash
UKCO="python3 ${CLAUDE_PLUGIN_ROOT}/scripts/ukco.py"
```

(If `CLAUDE_PLUGIN_ROOT` is empty, the script is at `../../scripts/ukco.py` relative to this skill's base directory.)
The company profile, knowledge, mail-watch state, alerts and the bookkeeping ledger are stored locally in `$UKCO_HOME` (default `~/.ukco/`), one folder per company. Several companies are supported; `$UKCO companies` lists them and `--company <slug>` / `companies --use <slug>` switches.

Always reply in the user's language (Turkish if they write Turkish), but keep official UK terms in English (e.g. "Confirmation Statement", "CT600", "authentication code") so they can find them on gov.uk.

Never ask the user to paste passwords, tokens or the Companies House authentication code into the chat. Always go through `$UKCO`.

## Steps

0. **Status and earlier knowledge.** Run `$UKCO companies`. If the hourly mail-watch ran before setup, it kept identifiers in the unassigned store: run `$UKCO knowledge status`; if `unassigned_knowledge_exists` is true (or the dir is `~/.ukco/knowledge`), read `$UKCO knowledge show identifiers` and `$UKCO knowledge index`. That knowledge was collected from the owner's own mailbox, so it belongs to the owner's company. Use the company name, CRN, ARD, UTR, VAT number, PAYE reference and due dates there to pre-fill the questions below (confirm values marked `(unverified)`).

1. **Sign in to uk-company cloud (first setup opens the browser).** Run `$UKCO cloud status --json`.
   - If `signed_in` is false, start the sign-in. This opens https://ukcompany.vafaill.co.uk in the user's browser, where they sign in (or create a free account) and approve the code:
     ```bash
     $UKCO login --start
     ```
     Tell the user, in their language, that a browser page opened (or give them the printed link if it says to open it themselves, e.g. in a Claude Code cloud session) and that they should check the code and press **Approve**. Then wait in chunks that fit the Bash timeout, repeating while it exits with code 2:
     ```bash
     $UKCO login --wait --timeout 100
     ```
     Never ask for the password or the token in the chat. If the user says they want to stay offline, skip sign-in: everything works locally.
   - **Free plan** (or skipped): everything is stored locally, one folder per company under `$UKCO_HOME/companies/<slug>/` (default `~/.ukco`). In a Claude Code cloud session the container is temporary, so set `UKCO_HOME` to a persistent private folder (for example a Claude project's shared files folder) before step 5, or suggest a cloud plan.
   - **Starter or Pro plan** (`$UKCO whoami` shows the plan): the knowledge is shared with every computer and Claude session the user signs in. Run `$UKCO cloud pull` now: on a new computer it downloads companies already in the cloud, so skip step 5 for a company that arrives this way and only confirm its details. After step 5 run `$UKCO cloud push`. From then on the SessionStart hook syncs in the background, the hourly mail-watch and the weekly update push what they write, and `$UKCO cloud sync` syncs by hand.
   - Plans and limits: Free £0 (local only, just you), Starter £5 a month (1 company, 25 MB, up to 3 people), Pro £15 a month (10 companies, 500 MB, up to 10 people). The user upgrades at https://ukcompany.vafaill.co.uk/pricing and reads their cloud knowledge at https://ukcompany.vafaill.co.uk/knowledge.
   - **Someone else's workspace.** If the user was invited to another person's workspace (for example their accountant's or co-director's), run `$UKCO cloud workspaces`, then `$UKCO cloud use <id>` and `$UKCO cloud pull --all`. `$UKCO whoami` shows the workspace in use.
   - **Read the knowledge in the browser on the Free plan:** see the `knowledge-viewer` skill (`$UKCO local`, run in the background). Mention it at the end of setup.

2. **Knowledge collected before setup.** If step 0 found unassigned knowledge, run `$UKCO knowledge adopt` after step 5 to move it under the company.

5. **Company profile.**
   - **Fastest path – Companies House API.** If the user has (or will get) a free API key from https://developer.company-information.service.gov.uk/ :
     ```bash
     COMPANIES_HOUSE_API_KEY=... $UKCO ch-sync <company number> --activate
     ```
     This fills name, incorporation date, accounting reference date (ARD), last accounts, confirmation statement dates, real due dates and directors. Never store the key in the repo; suggest putting it in their shell profile.

   - **Otherwise ask** (one compact question round, use AskUserQuestion where helpful):
     - Company name, number, incorporation date
     - Accounting reference date (year end) if changed from default (last day of incorporation month); date of last accounts filed (`last_accounts_made_up_to`) and last confirmation statement (`last_cs_made_up_to`) — skip for companies under a year old
     - VAT registered? If yes: quarterly/monthly/annual, which months the quarters end (stagger 1 = Mar/Jun/Sep/Dec, 2 = Apr/Jul/Oct/Jan, 3 = May/Aug/Nov/Feb), scheme (standard/flat_rate/cash)
     - PAYE registered? Pay day of month? Any employees other than directors?
     - Directors' identity verified at Companies House? Do directors file Self Assessment?
     - Associated companies (companies under common control) — affects CT limits

     Then:
     ```bash
     $UKCO init --name "Acme Ltd" --number 12345678 --incorporation-date 2024-05-10 \
       --set vat_registered=true vat_stagger=1 vat_frequency=quarterly paye_registered=true pay_day=25 \
             last_accounts_made_up_to=2025-05-31 last_cs_made_up_to=2025-05-09 directors_idv_verified=true
     ```
     If the company was added in step 2 the profile already exists as a stub (or was filled from the service); `init` / `ch-sync` with the same number update it, and every change is saved to the service.
     Update later with `$UKCO profile --set key=value ...`. Profile keys: name, number, incorporation_date, trading_start, ard (MM-DD), last_accounts_made_up_to, last_cs_made_up_to, vat_registered, vat_frequency, vat_stagger, vat_annual_year_end, vat_scheme, flat_rate_pct, paye_registered, paye_quarterly, pay_day, employees_other_than_directors, directors, director_self_assessment, mtd_itsa, directors_idv_verified, associated_companies, monthly_bookkeeping_reminder, bookkeeping_day, pension_redeclaration_due, ct_registered.

6. **Show the result**: `$UKCO deadlines -v --no-bookkeeping`. Ask the user to confirm anything shown as OVERDUE that is actually done, then `$UKCO done <id> ...`.

7. **Offer calendar reminders** (see the `deadlines` skill): Apple Calendar, Google Calendar, Outlook.

8. Tell the user the plugin will print upcoming deadlines automatically at the start of each Claude Code session (from the local cache, so it works offline).

9. **Weekly self-update + email alerts. This is required: an email connector is a requirement of this plugin.**
   - Check that an email-sending tool is connected, for example `mcp__claude_ai_Gmail__send_message`. If it is not, tell the user to connect Gmail (or Outlook) in their claude.ai connector settings before continuing. Without it, the weekly job cannot send alerts.
   - Store the settings (ask which address to notify; default to the user's own mailbox):
     ```bash
     $UKCO config --set notify_email=<address> language=en plugin_source_dir=<absolute path of the plugin source>
     ```
   - Install the weekly job. On macOS this uses launchd; on Linux, cron. The default is Monday 08:00.
     ```bash
     bash ${CLAUDE_PLUGIN_ROOT}/scripts/schedule-weekly.sh install 1 8
     ```
     Every week the job runs `claude -p` with the `weekly-update` skill. It scans GOV.UK, HMRC and Companies House for new rates and rules, updates `rates.json` and the guidance from official sources only, refreshes the installed plugin, and emails a digest when something changed or a deadline is close.
   - Offer to run it once now: `bash ${CLAUDE_PLUGIN_ROOT}/scripts/schedule-weekly.sh run-now`. It takes a few minutes.
   - **Daily deadline reminder emails.** Install them too (30, 14, 7, 3 and 1 day before each deadline, and on the day): `bash ${CLAUDE_PLUGIN_ROOT}/scripts/schedule-reminders.sh install 8`.
   - If the user has no computer that stays on, or is in a Claude Code cloud session, use the `automations` skill instead: it sets up both jobs as Claude Code cloud scheduled tasks.

10. **Hourly mail-watch (optional, recommended).** Offer to install it. Every hour it searches Gmail **read-only** for HMRC, Companies House, GOV.UK One Login, bank / accountant / payroll / pension mail and the company's name and numbers, then keeps a compact knowledge store (INDEX + topic files, stored in `~/.ukco/companies/<slug>/knowledge/`) and raises desktop alerts for urgent items (penalties, strike-off, enquiries, deadlines ≤ 7 days, suspected phishing). It never sends email; its findings go into the weekly digest. Cost: 24 short headless runs a day on Haiku (most runs find nothing new and stop early).
   ```bash
   bash ${CLAUDE_PLUGIN_ROOT}/scripts/schedule-mailwatch.sh install      # hourly
   bash ${CLAUDE_PLUGIN_ROOT}/scripts/schedule-mailwatch.sh run-now      # first run scans the last 30 days
   ```

## Data (if the user asks)

- All data is kept in `$UKCO_HOME` (default `~/.ukco`), one folder per company. `$UKCO companies` lists them and `$UKCO knowledge status` shows the knowledge folder. Deleting `~/.ukco/companies/<slug>/` removes a company locally; deleting `~/.ukco` removes everything local.
- On Starter or Pro the company folders are also stored at uk-company cloud (`$UKCO cloud status`). Sign-ins are listed, and can be removed, on the website's Account page; `$UKCO logout` signs this computer out and keeps the local copy.
- **Sync conflicts.** If `cloud sync` reports a CONFLICT, the file changed both here and in the cloud. The cloud copy is saved in `companies/<slug>/.conflicts/<path>.cloud-v<N>`. Merge it into the local file (keep both sides' facts, newest wins on a clash), then run `$UKCO cloud resolve <path>` and `$UKCO cloud push`.

## Honesty

This plugin replaces most routine accountant work for a simple owner-managed company, but say plainly when something needs a professional: R&D claims, group structures, share schemes (EMI), property/ATED, overseas income or permanent establishment, HMRC enquiries/investigations, insolvency, or audit-required companies.
