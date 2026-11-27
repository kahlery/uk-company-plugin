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

## Honesty

This plugin replaces most routine accountant work for a simple owner-managed company, but say plainly when something needs a professional: R&D claims, group structures, share schemes (EMI), property/ATED, overseas income or permanent establishment, HMRC enquiries/investigations, insolvency, or audit-required companies.
