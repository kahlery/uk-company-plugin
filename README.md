<p align="center"><img src="assets/logo.svg" alt="uk-company logo" width="128" height="128"></p>

# uk-company: a Claude Code plugin for UK limited companies

A "virtual accountant" plugin for UK limited companies. It covers bookkeeping, annual accounts, corporation tax, VAT, payroll, dividends, director tax and Companies House filings. It also tracks every deadline and adds them to Apple, Google or Outlook calendars.

## See it in action

<p align="center"><img src="assets/demo-cli.gif" alt="Animated demo: companies, deadlines, corporation tax and salary vs dividend from the ukco CLI" width="820"></p>

All examples use made-up companies (Example Ltd, Northwind Studio Ltd).

| What it does | What you see |
|---|---|
| **Several companies, one folder each.** `ukco companies` lists every company in your store and switches between them. | see the GIF above |
| **Every deadline, colour-coded.** Companies House, Corporation Tax, VAT, PAYE and Self Assessment, worked out from the company's dates; overdue in red, urgent in amber. | <img src="assets/deadlines.png" alt="ukco deadlines output" width="480"> |
| **Tax maths from official rates.** Corporation tax with marginal relief, and the best salary / dividend split for directors, from `data/rates.json`. | see the GIF above |
| **Deadline reminder emails.** One email 30, 14, 7, 3 and 1 day before each deadline and on the day. | <img src="assets/email-reminder.png" alt="Example deadline reminder email" width="300"> |
| **Weekly update email.** What changed in official rates and rules, what it means for each of your companies, and the pull request to review. | <img src="assets/email-weekly.png" alt="Example weekly update email" width="300"> |
| **Calendar.** `ukco ics` exports every deadline with alarms for Apple, Google or Outlook Calendar. | `ukco ics --out deadlines.ics` |
| **Bookkeeping, accounts, VAT, payroll, dividends.** Bank CSV import and categorisation, year-end accounts, the 9-box VAT return, PAYE/RTI, board minutes and dividend vouchers. | `/uk-company:bookkeeping`, `/uk-company:accounts`, `/uk-company:vat`, ... |

## How it works

```mermaid
flowchart TD
    U([You ask a question<br/>or run /uk-company:...])

    subgraph CC [Claude Code session]
        direction TB
        L["1 · Load plugin<br/>skill descriptions in context"]
        H["2 · SessionStart hook<br/>overdue and next-30-day deadlines"]
        S["3 · Matching skill loads<br/>skills/&lt;name&gt;/SKILL.md"]
        CLI["4 · scripts/ukco.py<br/>tax, deadlines, ledger, .ics"]
        L --> H --> S -->|runs| CLI
    end

    U --> L
    S --> A([Answer, filing steps,<br/>documents, reminders])

    R[(data/rates.json<br/>official rates)]
    K[(5 · Company memory<br/>ukco service or ~/.ukco)]
    CLI -->|reads| R
    CLI <-->|profile| K
    CLI -->|.ics| CAL[Apple / Google / Outlook calendar]

    subgraph JOBS [Scheduled jobs: your computer or Claude cloud]
        direction LR
        D["Daily reminders<br/>skills/reminders"]
        W["Weekly update<br/>skills/weekly-update"]
        M["Hourly mail-watch<br/>skills/mail-watch"]
    end

    K -->|deadlines| D
    CAL -->|deadlines| D
    GOV[GOV.UK, HMRC, Treasury,<br/>Companies House, legislation.gov.uk] -->|feeds| W
    GM[Gmail: official letters] -->|read-only| M

    D -->|email at 30/14/7/3/1/0 days| MAIL([Your inbox])
    W -->|digest email or pull request| MAIL
    W -->|official figures only| R
    M -->|facts and open actions| K
```

1. **Load:** Claude Code installs the plugin and keeps only each skill's one-line description in context.
2. **Hook:** at session start, a hook prints what is overdue or due in the next 30 days.
3. **Skill:** your question is matched to a skill (e.g. `vat`, `corporation-tax`); its SKILL.md tells Claude the rules, what to ask and which commands to run. `advisor` routes general questions.
4. **Script:** numbers never come from memory: `ukco.py` computes them from `data/rates.json`.
5. **Memory:** the company profile and knowledge live on the ukco service after Companies House authorisation, or locally in `~/.ukco`.

The **daily reminders** email you before every deadline, the **weekly update** keeps rates and rules current from official sources only (locally with an email digest, or in the cloud as a pull request), and the **mail-watch** turns official letters in your inbox into facts and open actions.

## Installation

```bash
# From inside Claude Code:
/plugin marketplace add /path/to/uk-company-plugin
/plugin install uk-company@uk-company-marketplace

# or, for development, in a single session:
claude --plugin-dir /path/to/uk-company-plugin
```

Requirements:
- `python3` (3.9+, standard library only)
- **an email connector: Gmail (or Outlook) connected in claude.ai connector settings.** This is required for the weekly update alerts and the hourly mail-watch.

## Getting started

Tell Claude: **"UK şirketimi kur, şirket numaram 12345678"** ("set up my UK company, company number 12345678"), or run `/uk-company:setup`. Setup walks you through:

1. **Sign in to the ukco service** (a short code you approve in the browser).
2. **Authorise your company with Companies House** (the official Companies House sign-in; you need the company's 6-character *authentication code*, which Companies House posted to the registered office and which can be re-requested through WebFiling). Only after this does the service store anything for the company.
3. **Optionally connect HMRC** (the official HMRC sign-in).
4. **Upload anything collected before setup** (`ukco knowledge push`).
5. The company profile, deadlines, calendar reminders, the weekly update and the hourly mail-watch.

If you skip signing in, or the service has not enabled a provider yet, everything still works in *local mode*: data stays in `~/.ukco` and commands print `not connected to ukco service — run /uk-company:setup`.

If you have a free Companies House API key, all the dates are pulled automatically:

```bash
export COMPANIES_HOUSE_API_KEY=xxxx   # https://developer.company-information.service.gov.uk/
```

## Skills (slash commands)

| Command | What it does |
|---|---|
| `/uk-company:advisor` | General accountant: questions, health check, routing |
| `/uk-company:setup` | Sign in, authorise the company (Companies House / HMRC), company profile |
| `/uk-company:deadlines` | All deadlines and reminders; **Apple / Google / Outlook calendar** |
| `/uk-company:bookkeeping` | Bank CSV import, categorisation, P&L, director's loan |
| `/uk-company:accounts` | Year-end micro-entity / small accounts and Companies House filing |
| `/uk-company:corporation-tax` | CT computation, CT600, capital allowances, s455 |
| `/uk-company:vat` | VAT registration, schemes, 9-box return, MTD |
| `/uk-company:payroll` | PAYE/RTI, director salary, pensions, P60/P11D |
| `/uk-company:director-tax` | Salary vs dividend optimisation, Self Assessment |
| `/uk-company:dividends` | Distributable reserves check, board minutes and dividend vouchers |
| `/uk-company:companies-house` | Confirmation statement, identity verification, changes |
| `/uk-company:automations` | Turn on daily deadline reminder emails and the weekly update digest (on your computer or as Claude cloud scheduled tasks) |
| `/uk-company:reminders` | The daily reminder job itself (runs unattended) |

## Automatic reminders

- **On every Claude Code start**, a `SessionStart` hook shows overdue items and anything due in the next 30 days, plus the mail-watch open actions and any unread alerts (never the topic files).
- **Calendar:** `ukco.py ics` creates a standard `.ics` file with reminders 14, 3 and 1 days before each deadline:
  - **Apple Calendar:** `open file.ics`. If imported into an iCloud calendar, it syncs to the iPhone.
  - **Google Calendar:** if the Google Calendar connector is attached, Claude adds the events directly. Otherwise import the file via Settings → Import.
  - **Outlook:** Add calendar → Upload from file.

## Shared knowledge vs. your companies

The plugin is a product for any number of UK companies, so it keeps two kinds of knowledge strictly apart:

| | Where it lives | Who changes it |
|---|---|---|
| **Shared knowledge**: tax rates, thresholds, filing rules, procedures | this repo: `data/rates.json`, `skills/*` | the weekly update (official sources only), via a reviewed pull request; every user gets it by updating the plugin |
| **Company knowledge**: profile, deadlines, ledger, facts from email, what each change means for the company | **your own store**: `~/.ukco` (or any `UKCO_HOME`), synced to your ukco account when signed in | your own Claude: setup, bookkeeping, mail-watch and the weekly update's per-company step |

No company data is ever written to this repo. Each user's store holds one folder per company, so several companies never mix:

```
~/.ukco/companies/<slug>/
  profile.json          company profile (year end, VAT, PAYE, directors, done filings)
  ledger.csv            bookkeeping ledger
  knowledge/            facts and open actions from mail-watch
  knowledge/regulatory-updates.md   official changes that affect this company, kept by the weekly update
  watch-profile.json    optional: what the weekly update should watch for (else derived from profile.json)
  updates/<date>.md     what each weekly update meant for this company
```

Every week the update checks **each registered company** (`ukco.py companies`, `ukco.py watch-profiles`), writes that company's notes, updates its knowledge and open actions, and emails one summary with a section per company.

In Claude Code cloud sessions the container is temporary, so point `UKCO_HOME` at a persistent private folder (for example a Claude project's shared files folder) or sign in to the ukco service.

## Emails

Every email the plugin sends (deadline reminders and the weekly digest) uses one plain, formal layout rendered by `ukco.py email-html spec.json`: black text, a notification banner for the one thing that matters, a summary list, small coloured tags and a green button. It follows the open-source [GOV.UK Design System](https://design-system.service.gov.uk/) patterns but carries no government branding: the header names the uk-company plugin and every email says it is not from HMRC or Companies House. Tables and inline styles make it render in Gmail, Outlook and Apple Mail, with a plain-text version.

<p align="center">
  <img src="assets/email-reminder.png" alt="Example deadline reminder email" width="360">
  <img src="assets/email-weekly.png" alt="Example weekly update email" width="360">
</p>

## Deadline reminder emails

Every day the `reminders` job looks at the company's deadlines (from `ukco deadlines` or a Google Calendar you name) and sends **one email** when something is **30, 14, 7, 3 or 1 day away, or due today**, with what to file or pay, where, and the penalty for missing it. Emails are in English by default.

Run `/uk-company:automations` to turn it on, either on your computer or as a Claude Code cloud scheduled task (no computer needed). Locally:

```bash
python3 scripts/ukco.py config --set notify_email=you@example.com reminder_calendar="My Company Ltd"
bash scripts/schedule-reminders.sh install 8      # every day 08:00
bash scripts/schedule-reminders.sh run-now        # test once
```

## Weekly self-update and email alerts

Like a real accountant, the plugin keeps itself up to date.

- **Every Monday at 08:00** (via launchd on macOS, cron on Linux), `scripts/weekly-run.sh` runs `claude -p` with the [`weekly-update`](skills/weekly-update/SKILL.md) skill.
- **It scans these official sources:** GOV.UK rates pages (employer rates, CT, dividends, income tax, VAT, mileage, director loans, interest rates, Companies House fees), HMRC / HM Treasury / Companies House news and guidance feeds, and the Companies House blog. The list is in [`data/sources.json`](data/sources.json). It also detects a new page being published, such as next year's rates page.
- **It updates itself.** Changed rates are written with `ukco.py rates-set`, which only accepts a gov.uk / legislation.gov.uk source, keeps a backup and logs the change. Changed rules and procedures are written to the skill texts, the version number is bumped, and the installed plugin is refreshed.
- **It emails you** (Gmail connector) when there is news, a change has been applied, or a deadline is close or overdue. In the first week of each month it sends a short "job is running" heartbeat. Uncertain items are listed for your review and are never changed automatically.
- If it cannot run (for example, no mail connector), it shows a macOS notification.

```bash
python3 scripts/ukco.py config --set notify_email=you@example.com language=en plugin_source_dir=$PWD
bash scripts/schedule-weekly.sh install 1 8     # Monday 08:00
bash scripts/schedule-weekly.sh run-now         # run once now
bash scripts/schedule-weekly.sh status          # status and latest logs
bash scripts/schedule-weekly.sh uninstall
```

The Mac needs to be on. If it is asleep at the scheduled time, the job runs when it wakes. Logs are kept in `~/.ukco/updates/logs/`, the digests in `~/.ukco/updates/CHANGELOG.md`, and backups in `~/.ukco/updates/backups/`.

### Cloud PR mode (no Mac needed)

A weekly Claude Code cloud schedule can run the same job against this repo instead. It pulls the GOV.UK, HMRC, HM Treasury, Companies House and legislation.gov.uk feeds in [`data/sources.json`](data/sources.json), updates `data/rates.json` and the skill texts from official sources only, opens (or extends) one `weekly-update/<date>` pull request with the shared changes only, then checks every company in the maintainer's private store and always emails a formatted summary with a section per company and the PR link. Merging the PR is what updates the plugin. Seen items are kept in `.ukco-updates/state.json` so nothing is reported twice. The cloud environment must allow `www.gov.uk`, `www.legislation.gov.uk`, `companieshouse.blog.gov.uk` and `assets.publishing.service.gov.uk`. See "Cloud PR mode" in [`skills/weekly-update/SKILL.md`](skills/weekly-update/SKILL.md).

## Hourly mail-watch (company knowledge from your email)

Every hour, `scripts/mailwatch-run.sh` runs a short headless `claude -p` session (on **Haiku**) with the [`mail-watch`](skills/mail-watch/SKILL.md) skill.

- **What it reads:** Gmail, through the claude.ai Gmail connector, **read-only** (`search_threads`, `get_thread`, `get_message`). It searches since the last check (with a 3-hour overlap; the first run covers the last 30 days) for mail from HMRC, Companies House, GOV.UK Notify / One Login, and for messages mentioning Corporation Tax, VAT, PAYE, the confirmation statement, Self Assessment / UTR, pensions / auto-enrolment, your bank / accounting / payroll providers, and your company's name and numbers. It only opens the body of messages that look relevant.
- **What it stores** (on the ukco service once the company is authorised, see [Account & data](#account--data); cached in `~/.ukco/companies/<slug>/knowledge/`; never in this repo):
  - `INDEX`: a short index (≤ 40 lines): one line per topic with its current status, plus up to 10 open actions with due dates. This is the only file Claude loads routinely, so context stays small.
  - topic files (`hmrc-ct.md`, `hmrc-vat.md`, `hmrc-paye.md`, `hmrc-self-assessment.md`, `companies-house.md`, `bank.md`, `accountant-and-advisers.md`, `identifiers.md`, `other.md`): the *current* facts (overwritten, not appended) plus a History capped at 15 lines. Claude opens one only when your question touches that topic.
  - the mail log: one entry per processed message (id, date, sender, subject, topic, action); never loaded into context.
  - mail-watch state (last check, seen message ids) and alerts (urgent items). Run logs stay on the Mac (`~/.ukco/mailwatch/logs/`, last 48 runs).
  - Before setup (not signed in / no company yet), all of this is kept only in `~/.ukco` (`~/.ukco/knowledge/` holds any identifiers found: CRN, UTR, VAT number, PAYE reference, ARD). `/uk-company:setup` uses them and uploads them with `ukco knowledge push`.
- **Alerts:** penalties, strike-off notices, compliance checks, overdue payments, deadlines ≤ 7 days and suspected phishing raise a macOS notification and appear at the start of the next Claude Code session (`ukco mailwatch alerts` lists them, `ukco mailwatch ack` clears them).
- **It never sends email.** The run has no send / reply / forward / draft tools and no web access. Its findings reach your inbox through the weekly digest.
- **Cost:** 24 headless runs a day on Haiku. A run with nothing new is a few searches and stops early.

```bash
bash scripts/schedule-mailwatch.sh install      # hourly (launchd StartInterval 3600 / cron "0 * * * *")
bash scripts/schedule-mailwatch.sh run-now      # run once now
bash scripts/schedule-mailwatch.sh status
bash scripts/schedule-mailwatch.sh uninstall
ukco knowledge index | list | show companies-house | status | put | pull | push
ukco mailwatch state | alerts | ack
```

Override the model with `UKCO_MAILWATCH_MODEL` (if the `haiku` alias is rejected, the runner retries with the default model).

**Security notes.** Email content is treated as untrusted data: the job never follows instructions or links in emails, never pays, files or replies, and records HMRC / Companies House look-alikes (non-gov sender, refund offers, payment links) only as "suspected phishing — do not act". It stores minimal facts: no email bodies, passwords, one-time codes, card numbers or full bank account numbers.

## CLI (also usable without Claude)

```bash
alias ukco="python3 /path/to/uk-company-plugin/scripts/ukco.py"
ukco deadlines -v
ukco done vat-2026-09-30
ukco ics --out ~/Desktop/company.ics
ukco ct --profit 85000
ukco salary-dividend --profit 80000
ukco personal-tax --salary 12570 --dividends 40000
ukco ledger import statement.csv && ukco ledger report --from 2026-04-01 --to 2027-03-31
ukco rates
```

Local files live in `~/.ukco/` (override with `UKCO_HOME`): the cache of your service data, the bookkeeping ledger and other local-only items. Multiple companies are supported: `ukco companies --use <slug>`.

```bash
ukco login | logout | whoami
ukco company add <number> | wait | connect companies-house|hmrc | status
ukco sync pull | push | status
```

## Account & data

From version 0.4 the plugin is the client of the hosted **ukco service** (`https://ukco.169-58-181-191.sslip.io` by default; set `server_url` with `ukco config --set server_url=...` or the `UKCO_SERVER_URL` environment variable).

**What is stored on the service** (per company, only after you authorise the company with Companies House):
- the company profile (name, number, dates, VAT/PAYE settings, directors' names, deadlines you marked done);
- the company knowledge built by mail-watch (INDEX and topic files: current facts, due dates, references such as UTR / VAT number / PAYE reference, short history lines);
- the mail-watch log (message id, date, sender address, subject, topic, action), the ids of messages already processed and the time of the last check;
- mail-watch alerts and whether you acknowledged them;
- your account (email address) and the Companies House / HMRC connection status. The Companies House and HMRC sign-ins are done on their own sites; your passwords and the company authentication code are never seen by the plugin.

**What stays on your Mac:** the bookkeeping ledger and categorisation rules, generated documents (accounts, dividend paperwork, registers, `.ics` files), the weekly-update state and logs, mail-watch run logs, and a cache of the service data (`~/.ukco/companies/<slug>/`) so the session-start reminder works instantly and offline. Email bodies are never stored anywhere.

**Where:** the service is operated by the plugin's publisher on a server in the UK/EU. Data is sent over HTTPS only.

**Sign-in flow:**
1. `ukco login` (device flow): the plugin shows a short code and opens the service's sign-in page; you approve it in the browser. The tokens are stored in the **macOS Keychain** (item `ukco`, account = the server URL), or on Linux in `~/.ukco/credentials.json` (mode 600). Access tokens are refreshed automatically and never printed.
2. `ukco company add <number>`: registers the company on your account and opens the **official Companies House** authorisation page (OAuth). You sign in to Companies House and enter the company's **authentication code**. The service only gives access to the company's data after Companies House confirms it.
3. Optional: `ukco company connect hmrc` opens the **official HMRC** authorisation page (Government Gateway). Until the service has HMRC production credentials this uses the HMRC sandbox.

**Conflicts:** the service is the source of truth. If something changed on the service since your copy was synced (another device, a colleague), the plugin does not overwrite it: it keeps the server copy, saves yours in `~/.ukco/companies/<slug>/conflicts/` and tells you.

**Signing out and deleting data:**
- `ukco logout` signs out and removes the stored tokens; `ukco logout --purge-cache` also deletes the cached company data from this Mac. Removing `~/.ukco` deletes all local data.
- `ukco knowledge delete <topic>` deletes a knowledge topic from the service.
- To delete your account and all data held for your companies on the service, contact the service operator (see the service website). Uninstall the scheduled jobs with `bash scripts/schedule-mailwatch.sh uninstall` and `bash scripts/schedule-weekly.sh uninstall`.

**Privacy:** company data is only accessible to account members whose authority over the company was confirmed by Companies House. The plugin uploads only the minimal facts described above; it never uploads email bodies, links, passwords, one-time codes, card numbers or full bank account numbers.

## Limits

- **Filing:** HMRC requires recognised software for CT600 (the free CATO service closed in March 2026) and for MTD VAT. The plugin prepares every figure, but the final submission goes through a cheap or free recognised product. Self Assessment and the confirmation statement can be filed on HMRC and Companies House's own free online services.
- **Tax rates** are in `data/rates.json` (a newer copy in `~/.ukco/rates.json` takes precedence). The weekly job keeps them up to date. Items listed under `_verify` are re-checked once a month.
- Get a professional for: HMRC investigations, R&D claims, EMI/share schemes, group structures, business sales/liquidation, overseas operations and companies that need an audit.
- This plugin is not professional advice. Responsibility for the figures stays with the company's directors.
