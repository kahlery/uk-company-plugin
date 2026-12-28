---
name: companies-house
description: Companies House compliance for a UK limited company - confirmation statement, identity verification for directors/PSCs, changes of directors, registered office, registered email, PSCs, shares and statutory registers. Use for "confirmation statement", "change director", "change address", "identity verification", "PSC", "Companies House".
---

# Companies House

```bash
UKCO="python3 ${CLAUDE_PLUGIN_ROOT}/scripts/ukco.py"   # fallback: ../../scripts/ukco.py from this skill dir
COMPANIES_HOUSE_API_KEY=... $UKCO ch-sync <number>   # refresh the public record + real due dates
```

## Confirmation statement (CS01), at least every 12 months

Before filing, check with the user:
- Directors and the company secretary (if any), and their service addresses
- **People with significant control (PSC):** anyone with more than 25% of shares or votes, or control by other means
- Share capital and the shareholder list. ECCTA reforms require full shareholder names for non-traded companies; check on gov.uk whether this is in force yet.
- SIC codes
- The registered office: an "appropriate address" (not a PO box)
- The **registered email address** (required; not shown publicly)
- The **lawful purpose statement**: confirm the company's intended future activities are lawful.

**Identity verification (IDV):** since 18 November 2025, all directors and PSCs must verify their identity through GOV.UK One Login (or an Authorised Corporate Service Provider) and give the company their personal code. Existing directors had to do this by their company's first confirmation statement after that date; PSCs who are not directors had to do it within 14 days of the start of their birth month. The 12-month transition ended on 17 November 2026, so anyone still unverified is now late, and Companies House is taking enforcement action (https://www.gov.uk/government/news/identity-verification-is-making-the-uks-company-register-more-trustworthy). Ask the user whether this has been done. If not, it is a priority. Afterwards: `$UKCO profile --set directors_idv_verified=true`. If the date of birth on the register is wrong, it must be corrected first by replacing the original filing: online in WebFiling for an AP01 or PSC01; by post with form RP01 plus only the name and date of birth sections of form IN01 if the person was added when the company was registered. Allow up to 20 working days (https://www.gov.uk/guidance/correcting-your-date-of-birth-with-companies-house). Coming next: register notes for people who missed their deadline, and filing restrictions (only verified officers/employees or ACSPs can file anything) no sooner than November 2027 with at least 6 months' notice (https://companieshouse.blog.gov.uk/2026/12/11/identity-verification-with-companies-house-one-year-on/).

Filing is online through the Companies House service, with a fee payable by card (check the current fee on gov.uk). The window opens on the review date and closes 14 days after it. You can file early, which resets the review date. Afterwards:

```bash
$UKCO done cs-<review date>
$UKCO profile --set last_cs_made_up_to=<made up date>
```

## Event-driven filings (within 14 days of the change)

| Change | Form |
|---|---|
| Appoint director | AP01 (new director must be ID-verified) |
| Director leaves | TM01 |
| Director's details change | CH01 |
| Registered office change | AD01 |
| New / ceased PSC | PSC01 to PSC07 |
| Share allotment | SH01 (within 1 month) |
| Change accounting reference date | AA01 (shorten any time; lengthen max once in 5 years, max 18 months) |
| Special resolutions, e.g. new Articles | within 15 days |

Company **statutory registers** (members, directors, directors' residential addresses, PSC, secretaries, charges) must be kept up to date at the registered office, or the company can elect to keep them on the public register. Offer to generate them as markdown or CSV files under `~/.ukco/companies/<slug>/registers/`.

## Avoiding strike-off

A company with overdue accounts or an overdue confirmation statement can receive a strike-off notice. Respond immediately. Filing the overdue documents usually stops the process. Watch post to the registered office and the registered email.

## Closing a dormant company

To close a company, use voluntary strike-off (DS01). The conditions:
- No trading or sales for 3 months.
- No name change in that period.
- All shareholders, creditors, HMRC and employees notified within 7 days.

Remaining assets go to the Crown, so distribute them first. For amounts over £25k, a Members' Voluntary Liquidation by an insolvency practitioner is needed for capital treatment (refer them to a professional).
