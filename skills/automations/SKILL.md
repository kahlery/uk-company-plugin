---
name: automations
description: Turn on the plugin's automatic jobs - daily deadline reminder emails and the weekly UK tax and Companies House update digest - either on the user's Mac/Linux machine (launchd/cron) or as Claude Code cloud scheduled tasks that need no computer. Use for "email me before deadlines", "send me reminders", "weekly updates", "set up automations", "schedule the jobs", "otomatik hatırlatma".
---

# Automatic jobs: deadline reminders and weekly updates

Two jobs, both optional:

| Job | Skill it runs | When | What the user gets |
|---|---|---|---|
| Deadline reminders | `reminders` | daily | one email when a deadline is 30, 14, 7, 3 or 1 day away or due today |
| Weekly update | `weekly-update` | weekly | an email digest of official tax and Companies House changes that affect the company |

Reply in the user's language; the emails are in English unless the user asks otherwise (`language`).

## 1. Collect settings (ask only for what is missing)

```bash
UKCO="python3 ${CLAUDE_PLUGIN_ROOT}/scripts/ukco.py"
$UKCO config
$UKCO companies
```

- **Email address(es)** for the emails (`notify_email`; several allowed, separated by commas, e.g. `a@example.com, b@example.com`). Use one the user types or the address of their connected mailbox; confirm it.
- **Workspace mail list (cloud).** When the user is signed in to uk-company cloud, the jobs also email everyone on the workspace's mail list (`$UKCO cloud mail-list` shows it). The workspace owner and admins add members to it on the website's Workspace page; each member can take themselves off. Signed out or offline, the jobs use `notify_email` only. Tell the user this when they share a workspace.
- **Deadline source.** Either a company profile (`/uk-company:setup`) or a Google Calendar holding the deadlines. If the user has Google Calendar connected and no deadline calendar yet, offer to create one with the `deadlines` skill (one event per deadline, on the due date). Record the calendar's name as `reminder_calendar`.
- **Times.** Default: reminders every day 08:00, weekly update Monday 08:00, in the user's time zone.
- **Mail connector.** An email-sending tool (Gmail or Outlook connector) must be connected; Google Calendar too if a calendar is the deadline source. If missing, tell the user to connect it in claude.ai → Settings → Connectors.

Save them for local runs:

```bash
$UKCO config --set notify_email=<address> reminder_calendar="<calendar name>" language=en
```

## 2. Choose where the jobs run

Ask once, recommend **cloud** unless the user prefers their own machine.

### A. On the user's computer (Mac or Linux; it must be on or wake at the time)

```bash
bash ${CLAUDE_PLUGIN_ROOT}/scripts/schedule-reminders.sh install 8      # daily 08:00
bash ${CLAUDE_PLUGIN_ROOT}/scripts/schedule-weekly.sh install 1 8       # Monday 08:00
bash ${CLAUDE_PLUGIN_ROOT}/scripts/schedule-reminders.sh run-now        # test once
```

`status` and `uninstall` work the same way. Logs: `~/.ukco/reminders/logs/` and `~/.ukco/updates/logs/`.

### B. Claude Code cloud scheduled tasks (no computer needed)

**Company store.** A cloud container is temporary, so the jobs need a persistent private place for the user's companies (one folder per company): a persistent folder such as a Claude project's shared files folder (`/mnt/project-files/ukco`). Create the companies there first: `UKCO_HOME=<store> $UKCO init --name ... --number ... --incorporation-date ...` for each company (or `/uk-company:setup` with that `UKCO_HOME`), and `UKCO_HOME=<store> $UKCO config --set notify_email=... reminder_calendar=... language=en`. Never put company data in the plugin repo.

Create two scheduled tasks with whatever scheduling tool this session offers (for example a `create_trigger` / scheduled-task tool, or the `/schedule` command in Claude Code). Each run must start a **fresh session**, must have the Gmail (and, if used, Google Calendar) connector, and its environment must have this plugin installed (enable `uk-company@uk-company-marketplace`, or check out the plugin repo). The weekly task's environment must also allow `www.gov.uk`, `www.legislation.gov.uk`, `companieshouse.blog.gov.uk` and `assets.publishing.service.gov.uk`; if the tool can propose environment changes, propose exactly those hosts.

Use a time-zone-aware schedule, e.g. `CRON_TZ=Europe/London 0 8 * * *` and `CRON_TZ=Europe/London 0 8 * * 1`. Fill in the placeholders:

**Daily reminders prompt**

```
Run the uk-company plugin's daily deadline reminder job: read skills/reminders/SKILL.md from the uk-company plugin and follow it exactly.
Settings: company store UKCO_HOME=<store> (every company in it); notify_email <address, or addresses separated by commas>; reminder_calendar "<calendar name or id>" (optional); reminder_days 30,14,7,3,1,0; language en; time zone <IANA zone>.
Run unattended, never ask questions, send at most one email, never include tax references, codes or bank details.
```

**Weekly update prompt**

```
Run the uk-company plugin's weekly update in cloud digest mode: read skills/weekly-update/SKILL.md from the uk-company plugin and follow its "Cloud digest mode" section.
Company store: UKCO_HOME=<store>. Do the per-company step (5b) for every company in it.
Email the digest to <address> in English. Run unattended and never ask questions. Change no files.
```

(Plugin maintainers who want the weekly run to update the plugin itself use "cloud PR mode" in the same skill instead.)

## 3. Confirm

Tell the user, in one short message: which jobs are on, when they run (in their time zone), where the emails go, the next date a reminder will actually be sent (the soonest deadline minus 30 days), and how to stop them (`uninstall`, or delete the scheduled task).
