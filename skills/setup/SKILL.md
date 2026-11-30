---
name: setup
description: Set up or update a UK limited company profile so deadlines, reminders and tax calculations work. Use when the user first installs the plugin, mentions a new company, gives a company number, or says their VAT/PAYE/year-end details changed.
---

# UK company setup

All tooling lives in one stdlib-only Python CLI:

```bash
UKCO="python3 ${CLAUDE_PLUGIN_ROOT}/scripts/ukco.py"
```

(If `CLAUDE_PLUGIN_ROOT` is empty, the script is at `../../scripts/ukco.py` relative to this skill's base directory.)
Data is stored in `~/.ukco/` (override with `UKCO_HOME`). Several companies are supported; `$UKCO companies` lists them and `--use <slug>` switches.

Always reply in the user's language (Turkish if they write Turkish), but keep official UK terms in English (e.g. "Confirmation Statement", "CT600") so they can find them on gov.uk.

## Steps

0. **Use what mail-watch already found.** If the hourly mail-watch ran before a profile existed, it kept identifiers in the unassigned store: run `$UKCO knowledge status`; if the dir is `~/.ukco/knowledge` (or `unassigned_knowledge_exists` is true) read `$UKCO knowledge show identifiers` and `$UKCO knowledge index`. Use the company name, CRN, ARD, UTR, VAT number, PAYE reference and due dates there to pre-fill the questions below (confirm values marked `(unverified)` with the user). After the profile is created, run `$UKCO knowledge adopt` to move that knowledge under the company.

1. **Fastest path – Companies House API.** If the user has (or will get) a free API key from https://developer.company-information.service.gov.uk/ :
   ```bash
   COMPANIES_HOUSE_API_KEY=... $UKCO ch-sync <company number> --activate
   ```
   This fills name, incorporation date, accounting reference date (ARD), last accounts, confirmation statement dates, real due dates and directors. Never store the key in the repo; suggest putting it in their shell profile.

2. **Otherwise ask** (one compact question round, use AskUserQuestion where helpful):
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
   Update later with `$UKCO profile --set key=value ...`. Profile keys: name, number, incorporation_date, trading_start, ard (MM-DD), last_accounts_made_up_to, last_cs_made_up_to, vat_registered, vat_frequency, vat_stagger, vat_annual_year_end, vat_scheme, flat_rate_pct, paye_registered, paye_quarterly, pay_day, employees_other_than_directors, directors, director_self_assessment, mtd_itsa, directors_idv_verified, associated_companies, monthly_bookkeeping_reminder, bookkeeping_day, pension_redeclaration_due, ct_registered.

3. **Show the result**: `$UKCO deadlines -v --no-bookkeeping`. Ask the user to confirm anything shown as OVERDUE that is actually done, then `$UKCO done <id> ...`.

4. **Offer calendar reminders** (see the `deadlines` skill): Apple Calendar, Google Calendar, Outlook.

5. Tell the user the plugin will print upcoming deadlines automatically at the start of each Claude Code session.

6. **Weekly self-update + email alerts. This is required: an email connector is a requirement of this plugin.**
   - Check that an email-sending tool is connected, for example `mcp__claude_ai_Gmail__send_message`. If it is not, tell the user to connect Gmail (or Outlook) in their claude.ai connector settings before continuing. Without it, the weekly job cannot send alerts.
   - Store the settings (ask which address to notify; default to the user's own mailbox):
     ```bash
     $UKCO config --set notify_email=<address> language=tr plugin_source_dir=<absolute path of the plugin source>
     ```
   - Install the weekly job. On macOS this uses launchd; on Linux, cron. The default is Monday 08:00.
     ```bash
     bash ${CLAUDE_PLUGIN_ROOT}/scripts/schedule-weekly.sh install 1 8
     ```
     Every week the job runs `claude -p` with the `weekly-update` skill. It scans GOV.UK, HMRC and Companies House for new rates and rules, updates `rates.json` and the guidance from official sources only, refreshes the installed plugin, and emails a digest when something changed or a deadline is close.
   - Offer to run it once now: `bash ${CLAUDE_PLUGIN_ROOT}/scripts/schedule-weekly.sh run-now`. It takes a few minutes.

7. **Hourly mail-watch (optional, recommended).** Offer to install it. Every hour it searches Gmail **read-only** for HMRC, Companies House, GOV.UK One Login, bank / accountant / payroll / pension mail and the company's name and numbers, then keeps a compact knowledge store (`~/.ukco/companies/<slug>/knowledge/INDEX.md` + topic files) and raises desktop alerts for urgent items (penalties, strike-off, enquiries, deadlines ≤ 7 days, suspected phishing). It never sends email; its findings go into the weekly digest. Cost: 24 short headless runs a day on Haiku (most runs find nothing new and stop early).
   ```bash
   bash ${CLAUDE_PLUGIN_ROOT}/scripts/schedule-mailwatch.sh install      # hourly
   bash ${CLAUDE_PLUGIN_ROOT}/scripts/schedule-mailwatch.sh run-now      # first run scans the last 30 days
   ```

## Honesty

This plugin replaces most routine accountant work for a simple owner-managed company, but say plainly when something needs a professional: R&D claims, group structures, share schemes (EMI), property/ATED, overseas income or permanent establishment, HMRC enquiries/investigations, insolvency, or audit-required companies.
