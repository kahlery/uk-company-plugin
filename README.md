<p align="center"><img src="assets/logo.svg" alt="uk-company logo" width="128" height="128"></p>

# uk-company: a Claude Code plugin for UK limited companies

A "virtual accountant" plugin for [Claude Code](https://claude.com/claude-code) for directors of UK limited companies. It covers bookkeeping, annual accounts, corporation tax, VAT, payroll, dividends, director tax and Companies House filings. It tracks every deadline, adds them to Apple, Google or Outlook calendars and can email you before each one. Optional jobs keep tax rates and rules up to date from official sources and turn official letters in your Gmail into facts and open actions.

It prepares figures, documents and filing steps. It never files, submits or pays anything for you, and it is not professional advice.

The plugin is free and keeps everything on your computer (`~/.ukco`). An optional cloud plan at [ukcompany.vafaill.co.uk](https://ukcompany.vafaill.co.uk) (Starter £5 a month, Pro £15 a month) shares your company knowledge between your computers and Claude Code cloud sessions, and lets you read it on the website. See [Cloud knowledge](#cloud-knowledge-shared-brain).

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
    K[(5 · Company memory<br/>~/.ukco, one folder per company)]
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
5. **Memory:** the company profile and knowledge live locally in `~/.ukco` (or any `UKCO_HOME`), one folder per company, and on a cloud plan are shared through [uk-company cloud](#cloud-knowledge-shared-brain).

The **daily reminders** email you before every deadline, the **weekly update** keeps rates and rules current from official sources only (locally with an email digest, or in the cloud as a pull request), and the **mail-watch** turns official letters in your inbox into facts and open actions.

## Installation

```bash
# From inside Claude Code, install from GitHub:
/plugin marketplace add kahlery/uk-company-plugin
/plugin install uk-company@uk-company-marketplace
```

For development, from a local clone:

```bash
# From inside Claude Code:
/plugin marketplace add /path/to/uk-company-plugin
/plugin install uk-company@uk-company-marketplace

# or in a single session:
claude --plugin-dir /path/to/uk-company-plugin
```

Requirements:
- `python3` (3.9+, standard library only)
- **an email connector: Gmail (or Outlook) connected in claude.ai connector settings.** This is required for the weekly update alerts and the hourly mail-watch.

## Getting started

Tell Claude: **"UK şirketimi kur, şirket numaram 12345678"** ("set up my UK company, company number 12345678"), or run `/uk-company:setup`. Setup walks you through:

1. The company profile (from Companies House or your answers) and its deadlines.
2. Calendar reminders.
3. The weekly update and the hourly mail-watch.

The first setup opens [ukcompany.vafaill.co.uk](https://ukcompany.vafaill.co.uk) in your browser to sign in (see [Cloud knowledge](#cloud-knowledge-shared-brain)); you can skip it and stay local. Everything is stored in `~/.ukco` (see [Data](#data)). If the hourly mail-watch ran before setup, setup moves what it found under the company (`ukco knowledge adopt`).

If you have a free Companies House API key, all the dates are pulled automatically:

```bash
export COMPANIES_HOUSE_API_KEY=xxxx   # https://developer.company-information.service.gov.uk/
```

## Skills (slash commands)

| Command | What it does |
|---|---|
| `/uk-company:advisor` | General accountant: questions, health check, routing |
| `/uk-company:setup` | Company profile, deadlines, calendar and automations |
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
| `/uk-company:knowledge-viewer` | Open the company knowledge on this computer in the browser (`ukco local`), and share cloud knowledge in a workspace |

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
| **Company knowledge**: profile, deadlines, ledger, facts from email, what each change means for the company | **your own store**: `~/.ukco` (or any `UKCO_HOME`), on your own machine or a private folder you choose | your own Claude: setup, bookkeeping, mail-watch and the weekly update's per-company step |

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

In Claude Code cloud sessions the container is temporary, so point `UKCO_HOME` at a persistent private folder (for example a Claude project's shared files folder).

## Emails

Every email the plugin sends (deadline reminders and the weekly digest) uses one layout in the uk-company brand, rendered by `ukco.py email-html spec.json`: the origami lion logo, slate `#354656` for the brand bar, links and the pill button, a rounded notification card for the one thing that matters, a summary card, and small tonal tags (red overdue, amber due soon, green done). It matches the [website](https://ukcompany.vafaill.co.uk) and carries no government branding: every email says it is not from GOV.UK, HMRC or Companies House. Tables and inline styles make it render in Gmail, Outlook and Apple Mail (light and dark), with a plain-text version.

<p align="center">
  <img src="assets/email-reminder.png" alt="Example deadline reminder email" width="360">
  <img src="assets/email-weekly.png" alt="Example weekly update email" width="360">
</p>

## Deadline reminder emails

Every day the `reminders` job looks at the company's deadlines (from `ukco deadlines` or a Google Calendar you name) and sends **one email** when something is **30, 14, 7, 3 or 1 day away, or due today**, with what to file or pay, where, and the penalty for missing it. Emails are in English by default.

Run `/uk-company:automations` to turn it on, either on your computer or as a Claude Code cloud scheduled task (no computer needed). Locally:

```bash
python3 scripts/ukco.py config --set notify_email=you@example.com reminder_calendar="My Company Ltd"
# several people: separate the addresses with commas
python3 scripts/ukco.py config --set notify_email="you@example.com, accountant@example.com"
bash scripts/schedule-reminders.sh install 8      # every day 08:00
bash scripts/schedule-reminders.sh run-now        # test once
```

### Workspace mail list

Signed in to uk-company cloud, the reminders and the weekly update also go to the workspace's **mail list**: the
members the workspace owner or an admin switched on under "Mail list" on the website's Workspace page. The owner is on
it by default; new members are added by the owner or an admin, and any member can take themselves off. Only members
of the workspace can be on it. Every email goes once, with all recipients in `to`: the local `notify_email` addresses
plus the mail list. Signed out or offline, the jobs send to `notify_email` only.

```bash
ukco cloud mail-list                      # the workspace's list (--json for scripts)
ukco cloud mail-list --recipients --json  # what the jobs use: notify_email + the list, with a fallback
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
- **What it stores** (locally in `~/.ukco/companies/<slug>/knowledge/`, see [Data](#data); never in this repo):
  - `INDEX`: a short index (≤ 40 lines): one line per topic with its current status, plus up to 10 open actions with due dates. This is the only file Claude loads routinely, so context stays small.
  - topic files (`hmrc-ct.md`, `hmrc-vat.md`, `hmrc-paye.md`, `hmrc-self-assessment.md`, `companies-house.md`, `bank.md`, `accountant-and-advisers.md`, `identifiers.md`, `other.md`): the *current* facts (overwritten, not appended) plus a History capped at 15 lines. Claude opens one only when your question touches that topic.
  - the mail log: one entry per processed message (id, date, sender, subject, topic, action); never loaded into context.
  - mail-watch state (last check, seen message ids) and alerts (urgent items). Run logs stay on the Mac (`~/.ukco/mailwatch/logs/`, last 48 runs).
  - Before setup (no company yet), this is kept in `~/.ukco/knowledge/` (any identifiers found: CRN, UTR, VAT number, PAYE reference, ARD). `/uk-company:setup` uses them and moves them under the company with `ukco knowledge adopt`.
- **Alerts:** penalties, strike-off notices, compliance checks, overdue payments, deadlines ≤ 7 days and suspected phishing raise a macOS notification and appear at the start of the next Claude Code session (`ukco mailwatch alerts` lists them, `ukco mailwatch ack` clears them).
- **It never sends email.** The run has no send / reply / forward / draft tools and no web access. Its findings reach your inbox through the weekly digest.
- **Cost:** 24 headless runs a day on Haiku. A run with nothing new is a few searches and stops early.

```bash
bash scripts/schedule-mailwatch.sh install      # hourly (launchd StartInterval 3600 / cron "0 * * * *")
bash scripts/schedule-mailwatch.sh run-now      # run once now
bash scripts/schedule-mailwatch.sh status
bash scripts/schedule-mailwatch.sh uninstall
ukco knowledge index | list | show companies-house | status | adopt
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

Local files live in `~/.ukco/` (override with `UKCO_HOME`): one folder per company (profile, knowledge, mail-watch state) plus the bookkeeping ledger. Multiple companies are supported: `ukco companies --use <slug>`.

## Data

All company data is kept in `~/.ukco` (override with `UKCO_HOME`), one folder per company under `companies/<slug>/`:
- the company profile (name, number, dates, VAT/PAYE settings, directors' names, deadlines you marked done);
- the company knowledge built by mail-watch and the weekly update (INDEX and topic files: current facts, due dates, references such as UTR / VAT number / PAYE reference, short history lines);
- the mail-watch log (message id, date, sender address, subject, topic, action), the ids of messages already processed, the time of the last check and alerts;
- the bookkeeping ledger and categorisation rules, generated documents (accounts, dividend paperwork, registers, `.ics` files), the weekly-update state and logs.

On the **Free** plan, or without signing in, nothing is uploaded. Email bodies, links, passwords, one-time codes, card numbers and full bank account numbers are never stored.

**Deleting data:** `ukco knowledge delete <topic>` deletes a knowledge topic; deleting `~/.ukco/companies/<slug>/` removes a company; deleting `~/.ukco` removes everything. Uninstall the scheduled jobs with `bash scripts/schedule-mailwatch.sh uninstall`, `bash scripts/schedule-weekly.sh uninstall` and `bash scripts/schedule-reminders.sh uninstall`.

## Cloud knowledge (shared brain)

[ukcompany.vafaill.co.uk](https://ukcompany.vafaill.co.uk) keeps each company folder in the cloud, so every computer and Claude Code cloud session you sign in works from the same company knowledge. You can also sign in on the website to browse and search it.

| Plan | Price | Cloud storage | UK Company Drive | Companies in the cloud | People in the workspace |
|---|---|---|---|---|---|
| Free | £0 | none: local only | – | – | just you |
| Starter | £5 a month | 25 MB | 1 GB | 1 | up to 3 |
| Pro | £15 a month | 500 MB | 10 GB | 10 | up to 10 |

- **Sign-in:** the first `/uk-company:setup` runs `ukco login`, which opens the website in your browser. You sign in (or create a free account) and approve the code shown in Claude Code. The plugin then keeps a token that you can remove at any time on the website's Account page. It is stored in the macOS Keychain, or in `~/.ukco/credentials.json` (mode 600) elsewhere. Nothing is pasted into the chat.
- **Sync:** on Starter or Pro, the SessionStart hook syncs in the background, the hourly mail-watch and the weekly update push what they write, and `ukco cloud sync` syncs by hand. Files are versioned: a file changed both on this computer and in the cloud is never overwritten. The cloud copy is saved under `companies/<slug>/.conflicts/`, and you merge it, then run `ukco cloud resolve <path>`.
- **Limits:** over a plan's limit, the cloud copy stays readable but new uploads are refused until you upgrade or remove files.
- **Workspaces:** every account has a workspace. On Starter or Pro the owner invites people on the website's
  Workspace page (single-use links that work for 7 days); they share the workspace's cloud knowledge. Members read and
  push. The owner can make a member an **admin**: admins invite and remove members and manage the mail list. Only the
  owner manages billing, admins, renaming and deleting the cloud copy. A member's plugin picks the shared
  workspace with `ukco cloud use <id>`; without it, the plugin uses the member's own workspace (as before 0.9.0).

```bash
ukco login                 # opens the browser; --start / --wait for non-interactive use
ukco whoami                # account, plan and usage
ukco cloud status          # last sync and local changes
ukco cloud sync            # pull, then push (--all for every company)
ukco cloud resolve         # list conflicts; with a path, mark it merged
ukco cloud workspaces      # workspaces you belong to (* = in use)
ukco cloud use <id>        # work in another workspace (or: personal)
ukco cloud mail-list       # who gets the workspace's emails (--recipients: plus notify_email)
ukco logout                # sign this computer out (local copy stays)
```

### UK Company Drive (Starter and Pro)

Next to the knowledge (Markdown notes the plugin writes), each workspace has **UK Company Drive** for the company's
real documents: letters from HMRC and Companies House, receipts, invoices, bank statements, signed accounts, as PDFs,
photos or spreadsheets of up to 100 MB each. Open it on the website under **Drive**: one folder per company plus
General, suggested folders (Companies House, HMRC, Bank, Receipts, Invoices, Accounts, Payroll, Contracts), drag and
drop upload, PDF and image preview, search, list and grid views. Everyone in the workspace can upload, rename and move;
only the owner deletes. When Claude processes a letter or receipt you give it, it files the document here
(bookkeeping and advisor skills). Over the plan's storage, documents stay readable but uploads stop.

```bash
ukco drive ls [acme-ltd/HMRC]                                     # usage and folders, or one folder
ukco drive put letter.pdf --company acme-ltd --folder HMRC         # --company general, --name, --replace (owner)
ukco drive get acme-ltd/HMRC/letter.pdf --out ~/Downloads          # or by id
ukco drive rm <id | path>                                          # owner only
ukco drive mkdir acme-ltd/Bank/2026
```

`ukco drive` exits with code 3 when you are not signed in or the plan has no Drive (or no room), so scripts and skills
can skip it.

### Open the knowledge on this computer (any plan)

On the Free plan the knowledge never leaves your computer, so the website cannot read it by itself. Ask Claude to
**"open my company knowledge"** (or run `ukco local`). This starts a small read-only server on `127.0.0.1` and opens
[ukcompany.vafaill.co.uk/local](https://ukcompany.vafaill.co.uk/local) with a one-time key in the link's `#` part, which
browsers never send to the website. Your browser then shows each company's profile, upcoming deadlines and knowledge
files straight from `~/.ukco`; nothing is uploaded.

- Only this computer can connect (it listens on `127.0.0.1`), every request needs the key, only the uk-company website
  may read the answers (CORS), and it can only read files inside `~/.ukco/companies`. It stops after 2 hours without
  use, or with Ctrl-C.
- Works in Chrome, Edge and Firefox. Chrome may ask you to allow the site to reach devices on your local network.
  Safari may block it; use another browser there.

```bash
ukco local                 # opens the browser; --port N, --no-browser
```

### Cloud knowledge site

[ukcompany.vafaill.co.uk](https://ukcompany.vafaill.co.uk) introduces the plugin, sells the cloud plans and shows your synced company knowledge. The screenshots use the made-up Example Ltd.

| Home | Plans | Company knowledge |
|---|---|---|
| <img src="assets/site-home.png" alt="Home page of ukcompany.vafaill.co.uk with an example Claude Code conversation" width="300"> | <img src="assets/site-pricing.png" alt="Plans page: Free, Starter and Pro" width="300"> | <img src="assets/site-knowledge.png" alt="Knowledge page showing the INDEX of the made-up Example Ltd" width="300"> |

The website's source is in [`web/`](web/) (SvelteKit, Stripe Checkout, SQLite). See [`web/README.md`](web/README.md) to run or deploy it.

## Limits

- **Filing:** HMRC requires recognised software for CT600 (the free CATO service closed in March 2026) and for MTD VAT. The plugin prepares every figure, but the final submission goes through a cheap or free recognised product. Self Assessment and the confirmation statement can be filed on HMRC and Companies House's own free online services.
- **Tax rates** are in `data/rates.json` (a newer copy in `~/.ukco/rates.json` takes precedence). The weekly job keeps them up to date. Items listed under `_verify` are re-checked once a month.
- Get a professional for: HMRC investigations, R&D claims, EMI/share schemes, group structures, business sales/liquidation, overseas operations and companies that need an audit.
- This plugin is not professional advice. Responsibility for the figures stays with the company's directors.
