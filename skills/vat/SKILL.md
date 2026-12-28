---
name: vat
description: UK VAT for a limited company - registration threshold monitoring, choosing a scheme (standard, flat rate, cash, annual), preparing the 9-box VAT return from the ledger, reverse charge on overseas services, and submitting via Making Tax Digital. Use for "VAT return", "KDV", "should I register for VAT", "flat rate scheme".
---

# VAT

```bash
UKCO="python3 ${CLAUDE_PLUGIN_ROOT}/scripts/ukco.py"   # fallback: ../../scripts/ukco.py from this skill dir
```

## Registration

- **Compulsory** when taxable turnover in the last rolling 12 months exceeds £90,000, or is expected to exceed it in the next 30 days alone. Register within 30 days of the end of the month in which the threshold was crossed.
- **Overseas services bought by a non-registered company:** until 31 March 2027 their value (reverse charge services) counts towards the threshold. From 1 April 2027 the reverse charge applies only if the UK customer is VAT registered; otherwise the overseas supplier must charge UK VAT, so these purchases stop counting and may cost 20% more (subject to Finance Bill 2026-27) (https://www.gov.uk/government/publications/revenue-and-customs-brief-17-2026-vat-reverse-charge-on-services-received-from-abroad).
- **Voluntary** registration makes sense if customers are VAT-registered businesses, or the company has significant VAT costs.
- After registering, the company can reclaim VAT incurred before registration: goods still held, bought in the last 4 years; services from the last 6 months.
- Deregistration is possible below £88,000.
- After registering: `$UKCO profile --set vat_registered=true vat_stagger=N vat_scheme=standard`.

## Schemes

| Scheme | When it fits |
|---|---|
| Standard (accrual) | Default. VAT is due on invoice date. |
| Cash accounting | Turnover up to £1.35m. VAT is due when paid, which helps cash flow if clients pay late. |
| Flat rate | Turnover up to £150k (ex VAT). Pay a fixed % of VAT-inclusive turnover and reclaim no input VAT (except capital assets over £2k). There is a 1% discount in the first year. **Limited cost trader** test: if goods cost less than 2% of turnover or less than £1,000 a year, the rate is 16.5%, which is usually worse than standard. |
| Annual accounting | One return a year with interim payments. Turnover up to £1.35m. |

For flat rate figures: `$UKCO vat-calc --flat-rate 14.5 --sales-net 30000 --goods-costs 200 --months 3`.

## Preparing a return (standard / cash)

1. Make sure the ledger covers the whole VAT quarter with the `vat` column filled for VAT-able items: `$UKCO ledger report --from <qtr start> --to <qtr end>`. This prints estimated boxes 1, 4, 5, 6 and 7. For the cash scheme, use payment dates (the ledger is bank-based, which matches the cash scheme). For accrual, use invoice dates: adjust for invoices issued or received but not yet paid.
2. **Reverse charge**: services bought from overseas suppliers (Google Ads, Meta, AWS, Adobe Ireland and others when they bill without UK VAT) add 20% of the cost to **both** box 1 and box 4, and the net amount to boxes 6 and 7. The net effect is nil for a fully taxable business, but it must be reported.
3. **Domestic reverse charge for construction (CIS)** and goods imports (postponed VAT accounting: box 1, 4 and 7 from the monthly PVA statement) are special cases. Explain them if relevant.
4. Final boxes:
   - Box 1: VAT due on sales
   - Box 2: VAT on EU acquisitions (NI only)
   - Box 3: 1 + 2
   - Box 4: VAT reclaimed
   - Box 5: net
   - Box 6: sales ex VAT
   - Box 7: purchases ex VAT
   - Boxes 8 and 9: NI goods only

   Check with `$UKCO vat-calc --output-vat X --input-vat Y --sales-net A --purchases-net B`.
5. **Sense checks:**
   - Box 1 is about 20% of box 6 for standard-rated sellers.
   - There is no input VAT on entertainment, or on cars that are not exclusively for business use.
   - Only 50% of VAT on car leasing is recoverable.
   - Fuel: apply the fuel scale charge if fuel is used privately.
   - Every input VAT claim needs a valid VAT invoice.

## Submitting

Making Tax Digital is mandatory. HMRC's portal no longer accepts typed-in returns, so submission must go through MTD-compatible software. This plugin prepares the figures and the digital records. For submission, use any HMRC-recognised MTD product, including low-cost "bridging" software that takes the figures from a spreadsheet (the ledger CSV or the box values qualify as digital records if the link is digital): https://www.gov.uk/guidance/find-software-thats-compatible-with-making-tax-digital-for-vat

Due date: 1 month + 7 days after the quarter end, for both the return and the payment. Direct debit is collected 3 working days later. Late returns accrue penalty points, with a £200 penalty at the threshold. Late payment penalties start from day 16, plus interest. For VAT periods starting on or after 1 April 2027 the first late payment penalty percentage rises from 3% to 4% (announced, subject to Finance Bill 2026-27; https://www.gov.uk/government/publications/penalty-reform-increase-in-schedule-26-penalty-percentages).

Afterwards: `$UKCO done vat-<quarter end>`.
