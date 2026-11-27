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

Requirements: `python3` (3.9+, standard library only). No other dependencies.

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

- **On every Claude Code start**, a `SessionStart` hook shows overdue items and anything due in the next 30 days.
- **Calendar:** `ukco.py ics` creates a standard `.ics` file with reminders 14, 3 and 1 days before each deadline:
  - **Apple Calendar:** `open file.ics`. If imported into an iCloud calendar, it syncs to the iPhone.
  - **Google Calendar:** if the Google Calendar connector is attached, Claude adds the events directly. Otherwise import the file via Settings → Import.
  - **Outlook:** Add calendar → Upload from file.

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
- **Tax rates** are in `data/rates.json`. Update this file after each Budget or April. The items listed under `_verify` should be confirmed on gov.uk.
- Get a professional for: HMRC investigations, R&D claims, EMI/share schemes, group structures, business sales/liquidation, overseas operations and companies that need an audit.
- This plugin is not professional advice. Responsibility for the figures stays with the company's directors.
