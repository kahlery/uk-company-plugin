---
name: director-tax
description: Personal tax for UK company directors/shareholders - optimal salary vs dividend split, dividend tax, Self Assessment return figures, payments on account, director's loan account, expenses and benefits, MTD for Income Tax. Use for "how should I pay myself", "maaş mı temettü mü", "self assessment", "dividend tax", "director's loan", "can I claim this expense".
---

# Director & shareholder tax

```bash
UKCO="python3 ${CLAUDE_PLUGIN_ROOT}/scripts/ukco.py"   # fallback: ../../scripts/ukco.py from this skill dir
$UKCO salary-dividend --profit 90000 [--directors 2] [--other 0] [--retain 10000] [--employment-allowance] [--year 2026-27]
$UKCO personal-tax --salary 12570 --dividends 40000 [--other 0] [--year 2026-27]
$UKCO rates --year 2026-27
```

The calculators use England, Wales and Northern Ireland income tax bands. For **Scottish taxpayers**, salary uses the Scottish bands, but dividend rates are UK-wide; say so.

## Pay-yourself planning (each tax year, before 5 April)

1. Get the expected company profit before director pay, from `$UKCO ledger report` (projected to the year end).
2. Run `salary-dividend`. Explain the recommended salary, the dividends, the total tax and the take-home pay.
3. Consider the user's other income, the £100k personal allowance taper (effective 60% band between £100k and £125,140), the High Income Child Benefit Charge (£60k–£80k), student loans, and pension contributions. Employer pension contributions avoid all of these. Spreading dividends across tax years to use the basic-rate band each year is legitimate. Dividends to a spouse are only fine if the spouse actually owns the shares (beware the settlements legislation).
4. Dividends need distributable reserves and proper paperwork (see the `dividends` skill).

## Self Assessment (personal return)

Required when there are dividends over £10,000, income not taxed at source, untaxed income over £2,500, income over £150k, or the High Income Child Benefit Charge applies.

For the return, collect:
- **Employment page:** P60 pay and tax deducted, and P11D benefits.
- **Dividends** from UK companies: the total from dividend vouchers dated within the tax year.
- Savings interest, rental income, other income.
- Pension contributions (relief-at-source gross-up for higher rate).
- Gift Aid.

Compute the liability with `personal-tax`, then remind the user:
- 31 January: balancing payment and the first payment on account.
- Late filing or late payment penalty with a reasonable excuse: an individual can appeal online (HMRC sign-in) or by post on form SA370; partnerships and agents must appeal by post (https://www.gov.uk/guidance/check-when-to-appeal-a-self-assessment-penalty-for-late-filing-or-late-payment).
- 31 July: the second payment on account.
- Payments on account apply if the bill is over £1,000 and less than 80% was taxed at source.

Filing: HMRC online services (free) or commercial software. Mark it done with `$UKCO done sa-<year>`.

**MTD for Income Tax:** from April 2026, it applies to those with self-employment and/or property income over £50k (£30k from April 2027, £20k from April 2028). Dividends and salary don't count toward the threshold. If it applies: `profile --set mtd_itsa=true`.

## Director's loan account (DLA)

- Track it with the `director_loan` category. Check the balance in `ledger report`.
- Overdrawn at the year end and not repaid within 9 months: the company pays s455 tax (refundable after repayment).
- Overdrawn by more than £10,000 at any time: a benefit in kind at the official rate of interest, reported on the P11D (Class 1A NIC), unless the director pays interest.
- Clearing a DLA with a dividend or bonus is OK if properly declared, and taxed accordingly.

## Expenses the company can pay (wholly and exclusively for business)

Allowable:
- Business travel, plus subsistence on business trips
- Mileage in the director's own car at the approved rate (2026-27: 55p a mile for the first 10,000 miles, then 25p; check `$UKCO rates`). Keep a log.
- Use of home: £6 a week flat, or a reasonable proportion of costs under a written agreement
- Professional subscriptions on HMRC's list
- Training related to the current business
- Accountancy and software costs
- Business insurance
- Phone, internet and equipment

Not allowable:
- Ordinary commuting
- Clothing (unless uniform or protective)
- Client entertainment (allowed but not tax deductible)
- Personal costs. These should go to the DLA or be treated as a benefit in kind.
