---
name: bookkeeping
description: Bookkeeping for a UK limited company - import bank statement CSVs, categorise transactions (with VAT), keep receipts, track the director's loan account and produce a profit & loss / tax estimate. Use for "import my bank statement", "categorise transactions", "how much profit", "director loan balance", "defter", "muhasebe kaydı".
---

# Bookkeeping

```bash
UKCO="python3 ${CLAUDE_PLUGIN_ROOT}/scripts/ukco.py"   # fallback: ../../scripts/ukco.py from this skill dir
```

The ledger is a CSV at `~/.ukco/companies/<slug>/ledger.csv` with columns `id,date,description,amount,category,vat,notes,source`. Money in is a positive amount and money out is negative. `vat` is the VAT included in the gross amount.

## Monthly routine

1. **Import** the bank export (most UK banks: Starling, Monzo, Tide, Barclays, HSBC, Lloyds and others export CSV):
   ```bash
   $UKCO ledger import ~/Downloads/statement.csv --account business-current
   ```
   Columns are auto-detected (Date / Description / Amount or Paid in + Paid out). Override them with `--date-col --desc-col --amount-col` or `--in-col --out-col`, use `--date-format %d/%m/%Y`, and use `--invert` if spending is shown as positive. Re-importing is safe because rows are de-duplicated.

2. **Categorise.** List with `$UKCO ledger list --uncategorised --json`, decide each category yourself, then write in bulk:
   ```bash
   $UKCO ledger set --items a1b2c3=software:10.00 d4e5f6=sales:200.00 0a9b8c=director_loan
   ```
   Format `id=category[:vat]`. See all categories with `$UKCO ledger categories`. Ask the user only about genuinely ambiguous items, such as personal vs business spending or a transfer to the director. For recurring payees, add a rule so future imports auto-categorise:
   ```bash
   $UKCO ledger rule --pattern "GOOGLE.*WORKSPACE" --category software --sign out --vat-rate 0.2
   ```

3. **Report:**
   ```bash
   $UKCO ledger report --from 2026-04-01 --to 2027-03-31
   ```
   This gives the P&L, disallowable add-backs, capital allowances (AIA), a taxable profit and CT estimate, dividends, the director's loan balance, a VAT box estimate and warnings.

## Categorisation rules of thumb

- **VAT:** only fill `vat` if the company is VAT registered on the standard or cash scheme and has a valid VAT invoice. 20% VAT inside a gross amount = gross/6. No VAT on: wages, bank charges, insurance, most train/air fares, postage stamps, Companies House fees, HMRC payments, or suppliers that are not VAT registered. Overseas SaaS (Google, Adobe and others) is often reverse charge: no `vat` on the bank line, but it affects VAT boxes 1/4/6/7 (see the `vat` skill).
- **Director pays personally for a business cost:** record it as `director_loan` (positive, because the company owes the director) and the expense as a manual entry: `$UKCO ledger add --date ... --description ... --amount -45.00 --category software`.
- **Director takes money that is not salary or declared dividend:** `director_loan` (negative). Watch the s455 / BIK warnings.
- **Equipment over about £500 with a multi-year life** (laptops, machinery): `capex`. These get full Annual Investment Allowance relief for tax.
- **Client entertainment and gifts** (except branded items under £50): `entertainment`, which is not deductible. Staff events up to £150 per head per year: `staff_welfare`.
- **HMRC payments:** `vat_payment`, `ct_payment` or `paye_nic`, depending on the payment reference.
- **Transfers between the company's own accounts:** `transfer`, so they are not counted twice.

## Records the user must keep

Keep these for at least 6 years: invoices issued and received, receipts, bank statements, payroll records, mileage logs, dividend minutes and vouchers, and the VAT digital records (MTD). Suggest a folder such as `~/.ukco/companies/<slug>/receipts/YYYY-MM/` and put the ledger `id` in receipt filenames.

## Filing documents in UK Company Drive (Starter / Pro)

When the user gives you a receipt, invoice, bank statement or an official letter (HMRC, Companies House, the bank) as a file, and you have processed it, also save the file in the workspace's **UK Company Drive** so everyone in the workspace has it:

```bash
$UKCO drive put "<file>" --company <slug> --folder <Receipts|Invoices|Bank|HMRC|Companies House|Accounts|Payroll|Contracts>
# e.g. --folder "Receipts/2026-12"; use --company general for documents of no particular company
# --name "2026-12-03 Stationery L0042.jpg" to give it a clearer name (include the ledger id for receipts)
```

- Do this only for files the user handed you or asked you to file, never for email attachments you have not been given.
- Exit code 3 means the user is not signed in, or the plan has no Drive or no room: say so once in a sentence (Starter and Pro include it) and carry on; the local copy is enough.
- `$UKCO drive ls [<company>/<folder>]` lists what is there; `$UKCO drive get <id|path> --out <dir>` downloads. Only the workspace owner can delete (`$UKCO drive rm`), so never delete on a member's behalf.
- Never upload files containing passwords, one-time codes or full card numbers.

## Limits

The ledger is cash based. At year end the `accounts` skill adds accruals, prepayments, debtors, creditors, depreciation and a bank reconciliation to turn this into statutory accounts.
