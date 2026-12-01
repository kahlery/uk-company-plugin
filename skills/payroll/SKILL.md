---
name: payroll
description: Run UK payroll for a small limited company (director-only or a few employees) - PAYE registration, director salary level, RTI FPS/EPS, paying HMRC, employment allowance, auto-enrolment pensions, P60/P11D year-end. Use for "payroll", "bordro", "director salary", "FPS", "EPS", "P60", "P11D", "employment allowance".
---

# Payroll (PAYE / RTI)

```bash
UKCO="python3 ${CLAUDE_PLUGIN_ROOT}/scripts/ukco.py"   # fallback: ../../scripts/ukco.py from this skill dir; Windows: py -3 (or python) instead of python3
$UKCO rates           # current thresholds
```

## Set-up

- Register as an employer with HMRC **before** the first payday, even when the only employee is a director paid above the lower earnings limit. After registering: `$UKCO profile --set paye_registered=true pay_day=28`.
- Software: **HMRC Basic PAYE Tools** is free for employers with fewer than 10 employees and handles FPS, EPS and P60 figures. Low-cost commercial alternatives are fine.
- Directors' NIC is calculated on an **annual earnings period**, so the software must flag the person as a director.

## Director salary level

Use `$UKCO salary-dividend --profit <profit before director pay> [--directors 2] [--employment-allowance]` to compare.
- Typical results for 2026-27:
  - With **no** employment allowance (a sole director is the only employee), a salary of **£12,570** usually wins. Employer NIC of 15% above £5,000 is outweighed by the corporation tax relief on salary plus NIC.
  - With employment allowance (2+ employees, or a second director on payroll), £12,570 has no employer NIC cost.
- A salary at or above the lower earnings limit gives a qualifying year for the state pension.
- Check whether the director has other jobs or income, because that changes the result. Use `--other`.

## Monthly cycle

1. Run payroll and send the **FPS** on or before payday.
2. Pay net wages from the business account.
3. Pay HMRC by the **22nd** of the following tax month (tax months end on the 5th). Quarterly payment is allowed if the average monthly PAYE is under £1,500 (`profile --set paye_quarterly=true`). Use the 13-character accounts office reference plus the year/month suffix.
4. Send an **EPS** by the 19th when no employees were paid in a month, or to claim the employment allowance (once per tax year), statutory pay recoveries or CIS deductions.
5. Ledger: net pay → `salaries`; HMRC payment → `paye_nic`; pension contributions → `employer_pension`.

## Employment allowance

Up to £10,500 off employer NIC per year. It is **not** available when the only employee paid above the secondary threshold is a director. Claim it through the EPS at the start of the tax year.

## Pensions (auto-enrolment)

- A company whose only staff are directors without employment contracts has no auto-enrolment duties. Tell The Pensions Regulator so it does not chase.
- With employees: enrol eligible workers (age 22 to state pension age, earning over £10,000), with minimum contributions of 8% of qualifying earnings (3% employer). File the declaration of compliance within 5 months, and re-declare every 3 years (`profile --set pension_redeclaration_due=YYYY-MM-DD`).
- Employer pension contributions for directors are deductible for the company and free of NIC. They are often more efficient than dividends; mention this when planning.

## Year end

- Final FPS of the tax year: mark it as the final submission.
- **P60** to every employee by 31 May.
- **P11D / P11D(b)** by 6 July if there were benefits in kind not payrolled (company car, private medical, beneficial loans over £10k, etc.). Pay **Class 1A NIC** by 22 July.
- Leavers get a P45. New starters provide a P45 or complete the starter checklist.

## Tax-free extras worth suggesting

- Trivial benefits: up to £50 each, capped at £300 a year for directors.
- Annual staff party: £150 per head.
- Mileage at the approved rate (55p a mile in 2026-27; check `$UKCO rates`).
- A mobile phone contract in the company's name.
- An electric car through the company, with a low benefit-in-kind percentage.
- Eye tests.
- Cycle to work.

Always check the conditions with the user before recommending any of these.
