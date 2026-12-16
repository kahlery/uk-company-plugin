---
name: knowledge-viewer
description: Open the company knowledge on this computer in the browser - the uk-company website reads it straight from ~/.ukco through a local, read-only link (nothing is uploaded; works on the Free plan). Use when the user asks to open, show, see or browse their company knowledge, profile, deadlines or knowledge files in the browser ("open my company knowledge", "şirket bilgilerimi tarayıcıda aç"), or asks why the website's Knowledge page is empty on the Free plan. Also covers workspaces (sharing cloud knowledge with other people on Starter / Pro).
---

# Open the company knowledge in the browser

```bash
UKCO="python3 ${CLAUDE_PLUGIN_ROOT}/scripts/ukco.py"
```

(If `CLAUDE_PLUGIN_ROOT` is empty, the script is at `../../scripts/ukco.py` relative to this skill's base directory.)

Reply in the user's language; keep official UK terms in English.

## On this computer (any plan, nothing uploaded)

1. Start the local bridge **in the background** (it keeps running until stopped), for example with the Bash tool's `run_in_background`:
   ```bash
   $UKCO local
   ```
   It serves `~/.ukco` read-only on `127.0.0.1` only, on a free port, with a one-time key, and opens
   `https://ukcompany.vafaill.co.uk/local#port=…&token=…` in the browser. The key is in the link's `#` part, so it never
   reaches the website's server; the browser reads the files from this computer.
2. Tell the user the page opened (or give them the `Open:` link from the output if no browser could be opened). They can
   see each company's profile, upcoming deadlines, the knowledge index and every file. Do not paste the link anywhere else.
3. It stops by itself after 2 hours without use. To stop it sooner, stop the background task (or Ctrl-C in a terminal).
   Run it again for a new link; old links stop working.

Notes: `--port N` picks the port, `--no-browser` only prints the link. Chrome may ask to allow the site to reach
devices on the local network: the user should allow it. Safari may block the page from reading `127.0.0.1`; suggest
Chrome, Edge or Firefox. In a Claude Code cloud session this does not apply (the files are not on the user's computer).

## In the cloud (Starter / Pro)

On a cloud plan the knowledge is also at https://ukcompany.vafaill.co.uk/knowledge after `$UKCO cloud push --all`
(the SessionStart hook keeps it in sync).

## Workspaces (sharing with other people)

- Every account has its own workspace. On Starter (3 people) or Pro (10 people) the owner invites others on
  https://ukcompany.vafaill.co.uk/workspace (a single-use link that works for 7 days). Members read and push the
  workspace's companies; only the owner manages billing and people.
- A member's plugin chooses the shared workspace once per computer:
  ```bash
  $UKCO cloud workspaces          # list, * = in use
  $UKCO cloud use <id | owner email | personal>
  $UKCO cloud sync --all
  ```
  `$UKCO whoami` shows the workspace in use. Without `cloud use`, the plugin works in the user's own workspace.
