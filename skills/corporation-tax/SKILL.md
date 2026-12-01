---
name: corporation-tax
description: Compute UK corporation tax (19%/25% with marginal relief), build the tax computation for the CT600, handle capital allowances, losses, s455 on director loans, and explain payment and filing. Use for "corporation tax", "kurumlar vergisi", "CT600", "how much tax will the company pay", "tax computation".
---

# Corporation tax

```bash
UKCO="python3 ${CLAUDE_PLUGIN_ROOT}/scripts/ukco.py"   # fallback: ../../scripts/ukco.py from this skill dir; Windows: py -3 (or python) instead of python3
$UKCO ct --profit 85000                       # 12-month period
$UKCO ct --profit 30000 --period-days 184     # short period: limits pro-rated
$UKCO ct --profit 85000 --associates 1        # limits shared with associated companies
```

Rates (FY2023 onwards): 19% when profits ≤ £50k, 25% when profits > £250k. Between the two, the main rate applies less marginal relief: (£250k − profits) × 3/200, which gives an effective marginal rate of 26.5%. The limits are divided by (1 + number of associated companies) and pro-rated for short periods.

## Tax computation (what goes into the CT600)

Start from the accounts' profit before tax:

```
Profit before tax (accounts)
+ depreciation, amortisation
+ client entertainment, gifts (other than ≤£50 branded with no food/drink/tobacco/vouchers)
+ fines and penalties, HMRC interest on late tax (late payment interest IS deductible, penalties are not)
+ private/non-business expenses, non-charitable donations
+ general provisions, capital items expensed
− capital allowances (see below)
− qualifying charitable donations
− brought-forward trading losses (subject to the £5m deductions allowance)
= Taxable total profits  → CT via `$UKCO ct`
```

`$UKCO ledger report --from .. --to ..` produces a first draft of these adjustments from categories.

**Capital allowances:**
- Annual Investment Allowance: 100% on plant and machinery up to £1m a year.
- Full expensing: 100% on new main-pool plant and machinery, with no cap.
- Cars: no AIA. Zero-emission new cars get 100% first-year allowance; other cars go to the main pool at 18% or the special rate pool at 6%, depending on CO₂.
- On disposal, the proceeds come back into the pool (balancing charges).

**Losses:** a trading loss can be carried back 12 months against profits, set against total profits of the same period, or carried forward.

**Director's loan (s455):** if the director owes the company at the year end and it is not repaid within 9 months and 1 day, the company pays s455 tax on the balance. The rate is in `$UKCO rates` (linked to the dividend upper rate; verify on gov.uk). It is reclaimable once the loan is repaid. Report it on the CT600A supplementary page. Note the anti-avoidance rules: repaying and re-borrowing £5k or more within 30 days is ignored.

**Associated companies:** companies under common control in the period, including through relatives in some cases. Ask the user, and set `profile --set associated_companies=N`.

**Large companies:** profits above £1.5m (divided by associates) pay by quarterly instalments. Tell the user to get professional help.

## Payment and filing

- Pay by 9 months + 1 day after the end of the CT period. Pay online using the 17-character payslip reference (UTR + 'A001' + period code, shown in HMRC online services). An incorrect reference is a common cause of misallocated payments.
- The CT600 is due 12 months after the period end, with iXBRL accounts and the computation. HMRC's free online filing (CATO) closed in March 2026, so the user needs HMRC-recognised commercial software. Many low-cost or free options exist for micro companies: https://www.gov.uk/government/publications/corporation-tax-commercial-software-suppliers . Provide the user with every figure/box value the software will ask for: turnover, profits, capital allowances, losses, CT600A loans, associated companies.
- Before filing, double-check that the period dates exactly match the CT accounting period. The first period of a company longer than 12 months needs two CT600s.
- Afterwards: `$UKCO done ct600-<period end> ctpay-<period end>`.

## R&D, creative reliefs, patent box

Out of scope for DIY. Recommend a specialist, and warn about R&D claim promoters (HMRC compliance focus).
