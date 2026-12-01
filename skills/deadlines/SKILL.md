---
name: deadlines
description: Show upcoming and overdue UK company deadlines (Companies House, HMRC corporation tax, VAT, PAYE, Self Assessment) and add them as reminders to Apple Calendar, Google Calendar, Outlook or any calendar app. Use for "what's due", "remind me", "add to my calendar", "takvime ekle", marking filings as done.
---

# Deadlines, reminders & calendar

```bash
UKCO="python3 ${CLAUDE_PLUGIN_ROOT}/scripts/ukco.py"   # fallback: ../../scripts/ukco.py from this skill dir; Windows: py -3 (or python) instead of python3
```

If no profile exists, run the `setup` skill first.

## Show deadlines

```bash
$UKCO deadlines                      # next 120 days + overdue
$UKCO deadlines --days 365 -v        # with descriptions, penalties, ids
$UKCO deadlines --category vat,payroll --json
```

Categories: accounts, corporation_tax, companies_house, vat, payroll, personal_tax, bookkeeping.
Statutory filings (accounts, CT, confirmation statement) stay visible as OVERDUE until marked done. Routine items dated before the profile's `tracking_since` are assumed handled.

Present them as a short table sorted by date, highlight OVERDUE and anything ≤14 days, and for each say *what to do next* (and which skill helps). After the user files/pays something: `$UKCO done <id>`. Mark the matching follow-up as well, for example `done ct600-2026-03-31 ctpay-2026-03-31`. When accounts or a confirmation statement are filed, also update the profile, for example `profile --set last_accounts_made_up_to=YYYY-MM-DD` or `last_cs_made_up_to=...`.

## Add to calendars

Always start by generating the standards-based iCalendar file. It works with every calendar app:

```bash
$UKCO ics --days 400 --alarms 14,3,1           # reminders 14, 3 and 1 day before
$UKCO ics --no-bookkeeping --out ~/Desktop/uk-company-deadlines.ics
```

Event UIDs are stable, so re-importing an updated file updates events instead of duplicating them in Apple Calendar and Outlook. Re-export after profile changes or every few months.

Then, by platform:

- **Apple Calendar (macOS/iPhone/iCloud):** run `open <file>.ics` on macOS (Windows: `cmd //c start "" "$(cygpath -w <file>.ics)"` from Git Bash opens it in the default calendar app, usually Outlook). Calendar.app opens the import dialog, where the user should choose a dedicated "UK Company" calendar. If that calendar is on iCloud it syncs to the iPhone. Alarms in the file are kept.
- **Google Calendar.** Two options:
  1. *Direct (preferred when available):* if a Google Calendar tool is connected (tool names containing `Google_Calendar` / `create_event`), first get the events with `$UKCO deadlines --days 400 --no-bookkeeping --json`. Search the calendar for existing events containing the ukco id to avoid duplicates. Then create all-day events: title `[Company] <title>`, description = description + penalty + link + `ukco id: <id>`, with popup reminders at 14, 3 and 1 days where the tool supports reminders. Ask once which calendar to use and confirm the count before creating many events.
  2. *Import:* calendar.google.com → Settings → Import & export → Import → pick the .ics and a dedicated calendar. Google ignores alarms inside imported files, so tell the user to set default notifications on that calendar.
- **Outlook / Microsoft 365:** open the .ics, or Outlook web → Calendar → Add calendar → Upload from file.
- **Other apps** (Proton, Fastmail, Thunderbird and so on): import the .ics.

Only create events after the user agrees to the target calendar. Writing to their calendar is an outward-facing action.

## Automatic reminders

The plugin's SessionStart hook prints overdue items and anything due in the next 30 days when a Claude Code session starts. If the user wants reminders outside Claude, the calendar alarms above cover that. Optionally suggest a weekly scheduled task (the `schedule` skill / cron) running `ukco.py deadlines --days 30` if they ask for email or push digests.

## Key rules behind the dates (for explaining)

- Accounts to Companies House: 9 months after the period end. For a first period over 12 months: 21 months from incorporation (or 3 months after the period end, if later).
- Corporation Tax payment: 9 months + 1 day after the end of the CT accounting period. CT600 filing: 12 months after the end of the period. A period of account over 12 months is split into two CT periods.
- Confirmation statement: within 14 days after the review date (anniversary).
- VAT: 1 month + 7 days after the quarter end (return and payment).
- PAYE: FPS on or before payday; payment by the 22nd (electronic); P60 by 31 May; P11D by 6 July; Class 1A by 22 July.
- Self Assessment: 31 January (return + balancing payment + 1st payment on account), 31 July (2nd payment on account), 5 October (registration).
