---
name: dividends
description: Declare and document dividends for a UK limited company correctly - check distributable reserves, write board minutes and dividend vouchers, record the payment, and explain dividend tax for shareholders. Use for "pay a dividend", "temettü dağıt", "dividend voucher", "board minutes", "interim dividend".
---

# Dividends

```bash
UKCO="python3 ${CLAUDE_PLUGIN_ROOT}/scripts/ukco.py"   # fallback: ../../scripts/ukco.py from this skill dir; Windows: py -3 (or python) instead of python3
```

Templates are in this skill's `templates/` directory: `board-minutes.md` and `dividend-voucher.md`.

## Process

1. **Check that the dividend is lawful (s830 CA 2006).** It can only be paid from distributable reserves, which means accumulated realised profits after tax, less any losses and earlier dividends.
   - Use the last accounts' retained earnings plus the current year's profit to date after the estimated CT. Get these from `$UKCO ledger report --from <year start> --to <today>`, using `post_tax_profit_estimate`, then subtract dividends already paid this year.
   - Use interim management accounts if the year is not finished.
   - If reserves are not enough, **stop and say so.** An unlawful dividend can be reclaimed from shareholders and HMRC may treat it as a loan or salary.
2. **Shareholders and classes.** Ask who holds which shares, and of what class. Dividends must be paid pro rata within a class. Different amounts per person need different share classes, which the Articles must allow.
3. **Board meeting minutes** for an interim dividend, declared by the directors. A final dividend is recommended by the directors and approved by ordinary resolution of the shareholders. Fill in `templates/board-minutes.md`.
4. **A dividend voucher per shareholder** per payment, from `templates/dividend-voucher.md`. It shows the company, the date, the shareholder, the shareholding, the amount per share and the total.
5. Save these under `~/.ukco/companies/<slug>/dividends/YYYY-MM-DD/`. Offer to export them as PDF if the user wants to sign and print.
6. **Pay** from the company bank account to the shareholder. The bank line in the ledger → `dividends_paid`. If it is credited to the DLA instead of being paid out, record it as `director_loan` (positive).
7. **Tax for the shareholder:** no tax is deducted at source. It is declared through Self Assessment. Estimate it with `$UKCO personal-tax --salary .. --dividends ..`. 2026-27 rates: £500 allowance, then 10.75% (basic rate band), 35.75% (higher), 39.35% (additional). Confirm with `$UKCO rates`.

## Good practice

- Regular monthly or quarterly interim dividends are fine. Each one needs its own minute and vouchers (or a single minute that declares a schedule).
- Avoid "dividends" that are really salary. Avoid paying them when the company is insolvent or has losses.
- Dividends are not a company expense and do not reduce corporation tax.
