# uk-company: a Claude Code plugin for UK limited companies

A "virtual accountant" plugin for UK limited companies. It covers bookkeeping, annual accounts, corporation tax, VAT, payroll, dividends, director tax and Companies House filings. It also tracks every deadline and adds them to Apple, Google or Outlook calendars.

## Installation

```bash
# From inside Claude Code:
/plugin marketplace add /Users/kahlery/Desktop/repos/uk-company-plugin
/plugin install uk-company@uk-company-marketplace

# or, for development, in a single session:
claude --plugin-dir /Users/kahlery/Desktop/repos/uk-company-plugin
```

Requirements:
- `python3` (3.9+, standard library only)
- **an email connector: Gmail (or Outlook) connected in claude.ai connector settings.** This is required for the weekly update alerts and the hourly mail-watch.

## Getting started

Tell Claude: **"UK şirketimi kur, şirket numaram 12345678"** ("set up my UK company, company number 12345678"), or run `/uk-company:setup`.

If you have a free Companies House API key, all the dates are pulled automatically:

```bash
export COMPANIES_HOUSE_API_KEY=xxxx   # https://developer.company-information.service.gov.uk/
```

## Skills (slash commands)

| Command | What it does |
|---|---|
| `/uk-company:advisor` | General accountant: questions, health check, routing |
| `/uk-company:setup` | Company profile (Companies House sync) |
| `/uk-company:deadlines` | All deadlines and reminders; **Apple / Google / Outlook calendar** |
| `/uk-company:bookkeeping` | Bank CSV import, categorisation, P&L, director's loan |
| `/uk-company:accounts` | Year-end micro-entity / small accounts and Companies House filing |
| `/uk-company:corporation-tax` | CT computation, CT600, capital allowances, s455 |
| `/uk-company:vat` | VAT registration, schemes, 9-box return, MTD |
| `/uk-company:payroll` | PAYE/RTI, director salary, pensions, P60/P11D |
| `/uk-company:director-tax` | Salary vs dividend optimisation, Self Assessment |
| `/uk-company:dividends` | Distributable reserves check, board minutes and dividend vouchers |
| `/uk-company:companies-house` | Confirmation statement, identity verification, changes |

## Automatic reminders

- **On every Claude Code start**, a `SessionStart` hook shows overdue items and anything due in the next 30 days, plus the mail-watch open actions and any unread alerts (never the topic files).
- **Calendar:** `ukco.py ics` creates a standard `.ics` file with reminders 14, 3 and 1 days before each deadline:
  - **Apple Calendar:** `open file.ics`. If imported into an iCloud calendar, it syncs to the iPhone.
  - **Google Calendar:** if the Google Calendar connector is attached, Claude adds the events directly. Otherwise import the file via Settings → Import.
  - **Outlook:** Add calendar → Upload from file.

## Weekly self-update and email alerts

Like a real accountant, the plugin keeps itself up to date.

- **Every Monday at 08:00** (via launchd on macOS, cron on Linux), `scripts/weekly-run.sh` runs `claude -p` with the [`weekly-update`](skills/weekly-update/SKILL.md) skill.
- **It scans these official sources:** GOV.UK rates pages (employer rates, CT, dividends, income tax, VAT, mileage, director loans, interest rates, Companies House fees), HMRC / HM Treasury / Companies House news and guidance feeds, and the Companies House blog. The list is in [`data/sources.json`](data/sources.json). It also detects a new page being published, such as next year's rates page.
- **It updates itself.** Changed rates are written with `ukco.py rates-set`, which only accepts a gov.uk / legislation.gov.uk source, keeps a backup and logs the change. Changed rules and procedures are written to the skill texts, the version number is bumped, and the installed plugin is refreshed.
- **It emails you** (Gmail connector) when there is news, a change has been applied, or a deadline is close or overdue. In the first week of each month it sends a short "job is running" heartbeat. Uncertain items are listed for your review and are never changed automatically.
- If it cannot run (for example, no mail connector), it shows a macOS notification.

```bash
python3 scripts/ukco.py config --set notify_email=you@example.com language=tr plugin_source_dir=$PWD
bash scripts/schedule-weekly.sh install 1 8     # Monday 08:00
bash scripts/schedule-weekly.sh run-now         # run once now
bash scripts/schedule-weekly.sh status          # status and latest logs
bash scripts/schedule-weekly.sh uninstall
```

The Mac needs to be on. If it is asleep at the scheduled time, the job runs when it wakes. Logs are kept in `~/.ukco/updates/logs/`, the digests in `~/.ukco/updates/CHANGELOG.md`, and backups in `~/.ukco/updates/backups/`.

## Hourly mail-watch (company knowledge from your email)

Every hour, `scripts/mailwatch-run.sh` runs a short headless `claude -p` session (on **Haiku**) with the [`mail-watch`](skills/mail-watch/SKILL.md) skill.

- **What it reads:** Gmail, through the claude.ai Gmail connector, **read-only** (`search_threads`, `get_thread`, `get_message`). It searches since the last check (with a 3-hour overlap; the first run covers the last 30 days) for mail from HMRC, Companies House, GOV.UK Notify / One Login, and for messages mentioning Corporation Tax, VAT, PAYE, the confirmation statement, Self Assessment / UTR, pensions / auto-enrolment, your bank / accounting / payroll providers, and your company's name and numbers. It only opens the body of messages that look relevant.
- **What it stores** (only in `~/.ukco`, never in this repo):
  - `companies/<slug>/knowledge/INDEX.md`: a short index (≤ 40 lines): one line per topic with its current status, plus up to 10 open actions with due dates. This is the only file Claude loads routinely, so context stays small.
  - topic files (`hmrc-ct.md`, `hmrc-vat.md`, `hmrc-paye.md`, `hmrc-self-assessment.md`, `companies-house.md`, `bank.md`, `accountant-and-advisers.md`, `identifiers.md`, `other.md`): the *current* facts (overwritten, not appended) plus a History capped at 15 lines. Claude opens one only when your question touches that topic.
  - `mail-log.jsonl`: one line per processed message (id, date, sender, subject, topic, action), capped at 2,000 lines; never loaded into context.
  - `mailwatch/state.json` (last check, seen message ids), `mailwatch/alerts.md` (urgent items), `mailwatch/logs/` (last 48 runs).
  - With no company profile yet, knowledge goes to `~/.ukco/knowledge/`, including any identifiers found (CRN, UTR, VAT number, PAYE reference, ARD); `/uk-company:setup` uses them and then moves them under the company (`ukco knowledge adopt`).
- **Alerts:** penalties, strike-off notices, compliance checks, overdue payments, deadlines ≤ 7 days and suspected phishing raise a macOS notification and appear at the start of the next Claude Code session (`ukco mailwatch ack` clears them).
- **It never sends email.** The run has no send / reply / forward / draft tools and no web access. Its findings reach your inbox through the weekly digest.
- **Cost:** 24 headless runs a day on Haiku. A run with nothing new is a few searches and stops early.

```bash
bash scripts/schedule-mailwatch.sh install      # hourly (launchd StartInterval 3600 / cron "0 * * * *")
bash scripts/schedule-mailwatch.sh run-now      # run once now
bash scripts/schedule-mailwatch.sh status
bash scripts/schedule-mailwatch.sh uninstall
ukco knowledge index | list | show companies-house | status
ukco mailwatch state | alerts | ack
```

Override the model with `UKCO_MAILWATCH_MODEL` (if the `haiku` alias is rejected, the runner retries with the default model).

**Security notes.** Email content is treated as untrusted data: the job never follows instructions or links in emails, never pays, files or replies, and records HMRC / Companies House look-alikes (non-gov sender, refund offers, payment links) only as "suspected phishing — do not act". It stores minimal facts: no email bodies, passwords, one-time codes, card numbers or full bank account numbers.

## CLI (also usable without Claude)

```bash
alias ukco="python3 /Users/kahlery/Desktop/repos/uk-company-plugin/scripts/ukco.py"
ukco deadlines -v
ukco done vat-2026-09-30
ukco ics --out ~/Desktop/company.ics
ukco ct --profit 85000
ukco salary-dividend --profit 80000
ukco personal-tax --salary 12570 --dividends 40000
ukco ledger import statement.csv && ukco ledger report --from 2026-04-01 --to 2027-03-31
ukco rates
```

Data is stored in `~/.ukco/` (override with `UKCO_HOME`). Multiple companies are supported: `ukco companies --use <slug>`.

## Limits

- **Filing:** HMRC requires recognised software for CT600 (the free CATO service closed in March 2026) and for MTD VAT. The plugin prepares every figure, but the final submission goes through a cheap or free recognised product. Self Assessment and the confirmation statement can be filed on HMRC and Companies House's own free online services.
- **Tax rates** are in `data/rates.json` (a newer copy in `~/.ukco/rates.json` takes precedence). The weekly job keeps them up to date. Items listed under `_verify` are re-checked once a month.
- Get a professional for: HMRC investigations, R&D claims, EMI/share schemes, group structures, business sales/liquidation, overseas operations and companies that need an audit.
- This plugin is not professional advice. Responsibility for the figures stays with the company's directors.
