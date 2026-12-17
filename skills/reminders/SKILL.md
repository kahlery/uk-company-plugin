---
name: reminders
description: Daily deadline reminder job - find the company's deadlines (ukco deadlines or the company's Google Calendar) and email the user when one is 30, 14, 7, 3 or 1 day away or due today. Runs unattended every day (scripts/reminders-run.sh locally, or a Claude Code cloud scheduled task); can be run manually ("check my deadline reminders", "send deadline reminders").
---

# Daily deadline reminders

You are running **unattended**, so nobody will answer questions. Never ask; decide conservatively. Do the work, send at most **one** email, and finish with a one-line summary.

## Settings

Read them from the prompt first, then from `ukco config` (`python3 ${CLAUDE_PLUGIN_ROOT:-<plugin dir>}/scripts/ukco.py config`). The prompt wins.

| Setting | Meaning | Default |
|---|---|---|
| `notify_email` | where reminders go: one address, or several separated by commas. Signed in to uk-company cloud, the workspace's **mail list** is added (see **Recipients**) | required unless the cloud mail list has someone |
| `reminder_calendar` | name or id of a Google Calendar that holds the company's deadlines | none |
| `reminder_days` | days-before at which to remind | `30,14,7,3,1,0` |
| `language` | email language | `en` (official UK terms always stay in English) |
| store | `UKCO_HOME`: the user's own company store (one folder per company) | `~/.ukco` |
| company | which companies | **every company in the store** (`$UKCO companies`) |

## 1. Collect deadlines

Use every source that is available and merge them. Two items are the same deadline when they have the same date and clearly the same filing or payment.

**A. ukco deadlines**, for each company in the store (`$UKCO companies`; use `--company <slug>`):

```bash
$UKCO --company <slug> deadlines --days 31 --overdue-days 7 --json --no-bookkeeping
```

Each item has `date`, `days_left`, `title`, `authority`, `description`, `penalty`. If the command says there is no company, skip this source.

**B. Google Calendar** (when `reminder_calendar` is set and a Google Calendar tool is available): resolve the calendar with the list-calendars tool, then list its events from today to 31 days ahead.
- Each event is a deadline on its own date (events from `ukco ics` are titled `[<Company>] <title>` on the due date).
- Except pre-reminder events: a title such as `... (1 month left: 01 May 2027)`, `... – 14 days left` or `Reminder: ...` points at a later deadline. Use the date it names as the deadline and do not count it twice. An event titled `... DUE TODAY` is the deadline itself.

If neither source is available, print `UKCO_FAILED: no deadline source (set up a company or reminder_calendar)` and stop.

## 2. Decide what to send

days left = deadline date − today (in the user's time zone; Europe/London if unknown).

- Remind when days left is exactly one of `reminder_days`.
- Also include anything **overdue by 1 to 7 days** that is not marked done (`ukco done`), once a week on Mondays, flagged OVERDUE.
- If nothing qualifies: send nothing, print `No reminders today.` and stop.

Because the thresholds are exact days, a daily run never repeats a reminder, so no state is kept.

## 3. Email

Needs an email-sending tool (for example a Gmail `send_message` tool). If none is available, print `UKCO_FAILED: mail connector missing` with the reminder text, so the local runner can show a desktop notification.

**Recipients.** Get them with:

```bash
$UKCO cloud mail-list --recipients --json
```

It returns `to`: the local `notify_email` addresses plus the cloud workspace's **mail list** (the members the workspace owner or an admin added on the website's Workspace page), without duplicates. When the user is not signed in to uk-company cloud, or the cloud cannot be reached, `to` is `notify_email` alone and `note` says why; carry on. An address given in the prompt is added to `to`. If `to` is empty, print `UKCO_FAILED: notify_email not set` with the reminder text and stop.

Send **one** email with every address of `to` in its `to` field (never one email per person) (with several companies: one section per company, company name in each item):

- **Subject:** one item: `[<Company>] <title> – <N> days left (<date>)`; due today: `[<Company>] DUE TODAY: <title>`; several: `[<Company>] <n> upcoming deadlines – next: <title> in <N> days`.
- **Body:** always use the plugin's email layout (the uk-company brand). Write a JSON spec and render it, never hand-write HTML:
  ```bash
  $UKCO email-html /tmp/reminder.json --out /tmp/reminder.html --text-out /tmp/reminder.txt
  ```
  Send the `.html` as `htmlBody` and the `.txt` as `body`. Spec (write plainly and formally; no emoji, no exclamation marks): `company`; `subtitle` "Deadline reminder"; `title` (e.g. "Corporation Tax payment due in 14 days"); `banner` {`title` "Important" (or "Due today" / "Overdue" with tone `red`), `text` the one thing to do and by when, including a weekend note}; `summary` rows: What, Due (weekday, date, days left), Who to file with or pay, If late (the penalty); a section "What you need to do" with one item per reminder (`badge` "Due in <N> days" with tone `amber`, or `red` when due today or overdue; `body`; `bullets`; `link` to the official how-to page); optionally "Also coming up" with the other deadlines in the next 60 days (tags tone `blue`); `cta` to the calendar event or the filing service; `footer` as below. For each deadline, soonest first, include:
  - the title, the date (with the weekday, and a note to finish a working day earlier if it falls on a weekend), and days left
  - what has to be done and where: HMRC online services for Corporation Tax / CT600 / VAT / PAYE, Companies House WebFiling or an approved software provider for accounts and the confirmation statement
  - the penalty for missing it, if known
  - the calendar event link, if the deadline came from the calendar
- Footer text: "Sent by the uk-company plugin's daily reminder. Mark a filing done with `ukco done <id>` or by deleting the calendar event."
- Write in English unless `language` says otherwise.
- Never include UTRs, authentication or activation codes, passwords, bank details or anything copied from email.

## 4. Finish

Print one line: how many deadlines were checked, which reminders were sent (title, days left), and whether the email was sent.
