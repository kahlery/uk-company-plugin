---
name: setup
description: Set up or update a UK limited company - sign in to the ukco service, authorise the company with Companies House (and optionally HMRC), upload knowledge collected earlier, then build the profile, deadlines, calendar, weekly update and mail-watch. Use when the user first installs the plugin, mentions a new company, gives a company number, or says their VAT/PAYE/year-end details changed.
---

# UK company setup

All tooling lives in one stdlib-only Python CLI:

```bash
UKCO="python3 ${CLAUDE_PLUGIN_ROOT}/scripts/ukco.py"   # Windows: py -3 (or python) instead of python3
```

(If `CLAUDE_PLUGIN_ROOT` is empty, the script is at `../../scripts/ukco.py` relative to this skill's base directory.)
The company profile, knowledge, mail-watch state and alerts are stored on the **ukco service** (the source of truth) once the user is signed in and the company is authorised; `~/.ukco/` keeps a cache, local-only data (the bookkeeping ledger) and, on Linux and Windows, the sign-in. Several companies are supported; `$UKCO companies` lists them and `--company <slug>` / `companies --use <slug>` switches.

Always reply in the user's language (Turkish if they write Turkish), but keep official UK terms in English (e.g. "Confirmation Statement", "CT600", "authentication code") so they can find them on gov.uk.

Never ask the user to paste passwords, tokens or the authentication code into the chat: every sign-in happens in their browser on the official site. Never use the API directly; always go through `$UKCO`.

## Steps

0. **Status and earlier knowledge.** Run `$UKCO whoami` and `$UKCO company status`. If the hourly mail-watch ran before setup, it kept identifiers in the unassigned store: run `$UKCO knowledge status`; if `unassigned_knowledge_exists` is true (or the dir is `~/.ukco/knowledge`), read `$UKCO knowledge show identifiers` and `$UKCO knowledge index`. That knowledge was collected from the owner's own mailbox, so it belongs to the owner's company. Use the company name, CRN, ARD, UTR, VAT number, PAYE reference and due dates there to pre-fill the questions below (confirm values marked `(unverified)`).

1. **Sign in to the ukco service** (skip if `whoami` already shows the account). Two calls, so the user sees the code before you wait:
   ```bash
   $UKCO login --start                     # prints the URL + a short code and opens the browser
   $UKCO login --wait --timeout 540        # Bash timeout 600000 ms; repeat once if it says "still waiting"
   ```
   Tell the user the code and the URL from the first call and ask them to approve the sign-in in the browser. The sign-in is stored in the macOS Keychain (Linux and Windows: `~/.ukco/credentials.json`; mode 600 on Linux, user-profile permissions on Windows).

2. **Add the company and authorise it with Companies House** (official Companies House sign-in, OAuth). This proves the user may act for the company; until it is done the service stores nothing for it.
   - Explain first: they need the company's **authentication code** (6 characters). Companies House posted it to the registered office when the company was formed; if lost, a new one can be requested through Companies House WebFiling (it arrives by post in about 5 days). They sign in with their Companies House account and enter the code on the Companies House site, never in this chat.
   ```bash
   $UKCO company add <company number> --no-wait              # creates it on the service, opens the Companies House page
   $UKCO --company <slug> company wait --timeout 540         # Bash timeout 600000 ms; polls until verified
   ```
   Use the slug the first call prints. If it says `still not verified`, ask whether they finished in the browser, then run `company wait` again, or `company connect companies-house --no-wait` for a fresh link.
   - `company_claimed`: another ukco account already holds this company; tell the user to contact the service operator. Continue in local mode.
   - `PROVIDER_NOT_CONFIGURED companies-house` (exit code 3): say plainly that **the service operator has not enabled the Companies House connection yet**, so the company stays in local mode (everything works, data stays on this computer); continue with step 5 and offer to retry later.

3. **Optional: connect HMRC** (official HMRC sign-in, OAuth; Government Gateway). Offer it; it lets the service read HMRC obligations. While the service only has HMRC *sandbox* credentials this is a test connection, so say so and do not rely on it for real figures.
   ```bash
   $UKCO --company <slug> company connect hmrc --no-wait
   $UKCO --company <slug> company status                    # after they finish in the browser
   ```
   `PROVIDER_NOT_CONFIGURED hmrc`: the operator has not enabled HMRC yet; skip this step.

4. **Upload knowledge collected before setup.** If step 0 found unassigned or local knowledge (or `company wait` said so):
   ```bash
   $UKCO --company <slug> knowledge push
   ```
   It moves `~/.ukco/knowledge/` under the company and uploads INDEX + topic files, the mail log, the seen-message ids and alerts. It is safe to run again. A `CONFLICT` line means the server already had a different copy of that topic: the server copy was kept and the local one saved under `conflicts/`; read both and merge with the user if it matters.
   If the company stays in local mode (not signed in, or a provider is not enabled yet), run `$UKCO knowledge adopt` after step 5 instead; `knowledge push` can upload it later.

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
     $UKCO config --set notify_email=<address> language=tr plugin_source_dir=<absolute path of the plugin source>
     ```
   - Install the weekly job. On macOS this uses launchd; on Linux, cron; on Windows, Task Scheduler. The default is Monday 08:00.
     ```bash
     bash ${CLAUDE_PLUGIN_ROOT}/scripts/schedule-weekly.sh install 1 8
     ```
     On **Windows** (Claude's Bash tool is Git Bash there; check with `uname -s`, which prints `MINGW64_NT-...`) use the PowerShell script instead. It registers the Task Scheduler task `ukco-weekly-update` for the current user (runs only while they are logged on, catches up after sleep/shutdown, no admin needed):
     ```bash
     powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$(cygpath -w "${CLAUDE_PLUGIN_ROOT}/scripts/schedule-weekly.ps1")" install 1 8
     ```
     (From a normal PowerShell/cmd prompt: `powershell -ExecutionPolicy Bypass -File <plugin dir>\scripts\schedule-weekly.ps1 install 1 8`.)
     Every week the job runs `claude -p` with the `weekly-update` skill. It scans GOV.UK, HMRC and Companies House for new rates and rules, updates `rates.json` and the guidance from official sources only, refreshes the installed plugin, and emails a digest when something changed or a deadline is close.
   - Offer to run it once now: `bash ${CLAUDE_PLUGIN_ROOT}/scripts/schedule-weekly.sh run-now` (Windows: the `.ps1` command above with `run-now`). It takes a few minutes.

10. **Hourly mail-watch (optional, recommended).** Offer to install it. Every hour it searches Gmail **read-only** for HMRC, Companies House, GOV.UK One Login, bank / accountant / payroll / pension mail and the company's name and numbers, then keeps a compact knowledge store (INDEX + topic files, stored on the ukco service once the company is authorised, cached in `~/.ukco/companies/<slug>/knowledge/`) and raises desktop alerts for urgent items (penalties, strike-off, enquiries, deadlines ≤ 7 days, suspected phishing). It never sends email; its findings go into the weekly digest. Cost: 24 short headless runs a day on Haiku (most runs find nothing new and stop early).
   ```bash
   bash ${CLAUDE_PLUGIN_ROOT}/scripts/schedule-mailwatch.sh install      # hourly
   bash ${CLAUDE_PLUGIN_ROOT}/scripts/schedule-mailwatch.sh run-now      # first run scans the last 30 days
   ```
   On **Windows** (task `ukco-mailwatch`, hourly, runs only while the user is logged on):
   ```bash
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$(cygpath -w "${CLAUDE_PLUGIN_ROOT}/scripts/schedule-mailwatch.ps1")" install
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$(cygpath -w "${CLAUDE_PLUGIN_ROOT}/scripts/schedule-mailwatch.ps1")" run-now
   ```

## Account and data (if the user asks)

- `$UKCO whoami`, `$UKCO company status`, `$UKCO sync status` show the account, the companies and what is not yet uploaded.
- `$UKCO logout` signs out (add `--purge-cache` to delete the cached company knowledge from this computer). The README section "Account & data" explains what the service stores and how to have it deleted.
- Not signed in, or the company not authorised: everything keeps working in local mode, and commands print one line: "not connected to ukco service — run /uk-company:setup".

## Honesty

This plugin replaces most routine accountant work for a simple owner-managed company, but say plainly when something needs a professional: R&D claims, group structures, share schemes (EMI), property/ATED, overseas income or permanent establishment, HMRC enquiries/investigations, insolvency, or audit-required companies.
