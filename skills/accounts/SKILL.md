---
name: accounts
description: Prepare UK statutory annual accounts for a micro-entity (FRS 105) or small company (FRS 102 Section 1A) from the bookkeeping ledger, including year-end adjustments, balance sheet, required statements and filing at Companies House. Use for "year end", "annual accounts", "yıllık hesaplar", "file accounts", "dormant accounts".
---

# Annual accounts

```bash
UKCO="python3 ${CLAUDE_PLUGIN_ROOT}/scripts/ukco.py"   # fallback: ../../scripts/ukco.py from this skill dir
```

Template: `templates/micro-entity-accounts.md` in this skill's directory.

## 1. Size and regime

Classify the company. It must meet 2 of 3 limits for two consecutive years (thresholds from April 2025):

| | Micro-entity | Small |
|---|---|---|
| Turnover | ≤ £1m | ≤ £15m |
| Balance sheet total | ≤ £500k | ≤ £7.5m |
| Employees (average) | ≤ 10 | ≤ 50 |

- Micro → FRS 105. This is the simplest option: no notes beyond the statutory minimum. The accounts are presumed to give a true and fair view.
- Small → FRS 102 Section 1A.
- Dormant (no significant transactions) → dormant accounts (AA02-style). Tell the user they still must file the confirmation statement and accounts.
- Not suitable for DIY: audit required, a group parent, an LLP, a charity, or investment entities. Recommend a professional for these.

## 2. Year-end checklist (ask the user / check the ledger)

1. All bank accounts imported up to the year end, with zero uncategorised rows: `$UKCO ledger report --from <start> --to <end>`
2. The closing bank balance per the statement equals the opening balance plus ledger movements. Ask for both balances.
3. **Debtors:** invoices issued but unpaid at year end. **Creditors:** bills received but unpaid, plus PAYE/VAT owed at the year end.
4. **Accruals** (costs incurred, not yet invoiced) and **prepayments** (costs paid in advance, such as annual insurance).
5. **Stock / work in progress** if relevant.
6. **Fixed assets:** cost brought forward plus `capex` additions, then depreciation (for example straight line over 3 years for computers). Depreciation is an accounting entry only; for tax it is added back and replaced by capital allowances.
7. **Corporation tax liability** for the year (from the `corporation-tax` skill). It is a creditor.
8. **Director's loan account** closing balance: a debtor if the director owes the company, a creditor if the company owes the director.
9. **Share capital** (for example 100 ordinary £1 shares) and **retained earnings** = brought forward + profit after tax − dividends.

Build the balance sheet and check that it balances: net assets = share capital + reserves. If it does not, find the difference before going further.

## 3. Produce the accounts

Fill `templates/micro-entity-accounts.md` and save it as `~/.ukco/companies/<slug>/accounts/<period-end>/accounts.md`.

A micro-entity must include:
- A balance sheet (Format 1 abbreviated). It must state:
  - the company is entitled to audit exemption under **s477 Companies Act 2006**
  - members have not required an audit under **s476**
  - the directors acknowledge their responsibilities for accounting records and preparing the accounts
  - the accounts are prepared in accordance with the **micro-entity provisions**
- The date of board approval and the signing director's name, on the balance sheet.
- Notes: average number of employees, and advances/credits to directors and guarantees (s413).

The P&L does not have to be filed for small/micro companies. The planned ECCTA requirement to file it from April 2028 has been paused by the government (https://www.gov.uk/government/publications/filing-your-companies-house-accounts, updated 23 Oct 2026). Abridged accounts are still accepted.

The full accounts (with the P&L) still go to the shareholders. HMRC receives the full accounts with the CT600.

## 4. Approve and file

1. Board approval: a short board minute, signed and dated by a director.
2. **Companies House:** file online. WebFiling and the new service accept micro and small accounts until **1 April 2028**; from then accounts can only be filed with commercial software in iXBRL (https://www.gov.uk/government/publications/filing-your-companies-house-accounts). Otherwise use commercial software. The deadline is in `$UKCO deadlines --category accounts`. Late filing penalties start at £150 and cannot be appealed except in exceptional circumstances.
3. **HMRC:** the same accounts in iXBRL format with the CT600. See the `corporation-tax` skill. HMRC's free CATO filing service closed in March 2026, so this needs HMRC-recognised software.
4. Afterwards: `$UKCO done accounts-<period-end>` and `$UKCO profile --set last_accounts_made_up_to=<period-end>`.

## 5. Common traps

- Dividends paid during the year that exceed available reserves are unlawful. Flag them, and they may need to be reclassified as a director's loan.
- Personal expenses in the ledger: reclassify them to the director's loan.
- Don't forget the year-end PAYE/VAT liabilities and the CT creditor.
- First accounts start on the incorporation date and may cover up to 18 months.
