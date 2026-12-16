#!/bin/bash
# Runs the weekly UK compliance update headlessly with Claude Code.
# Invoked by launchd (macOS) / cron (Linux) - see scripts/schedule-weekly.sh.
set -u

PLUGIN_DIR="$(cd "$(dirname "$0")/.." && pwd)"
UKCO_HOME="${UKCO_HOME:-$HOME/.ukco}"
export UKCO_HOME
LOG_DIR="$UKCO_HOME/updates/logs"
mkdir -p "$LOG_DIR"
LOG="$LOG_DIR/$(date +%Y-%m-%d_%H%M%S).log"

CLAUDE_BIN="${CLAUDE_BIN:-}"
if [ -z "$CLAUDE_BIN" ]; then
  for c in "$HOME/.local/bin/claude" /opt/homebrew/bin/claude /usr/local/bin/claude; do
    if [ -x "$c" ]; then CLAUDE_BIN="$c"; break; fi
  done
fi
if [ -z "$CLAUDE_BIN" ]; then CLAUDE_BIN="$(command -v claude)"; fi

notify() {
  if command -v osascript >/dev/null 2>&1; then
    osascript -e "display notification \"$1\" with title \"uk-company weekly update\""
  elif command -v notify-send >/dev/null 2>&1; then
    notify-send "uk-company weekly update" "$1"
  fi
}

if [ -z "$CLAUDE_BIN" ]; then
  echo "claude CLI not found" >"$LOG"
  notify "claude CLI not found - weekly update did not run"
  exit 1
fi

PROMPT="Run the weekly UK compliance update job now. Read $PLUGIN_DIR/skills/weekly-update/SKILL.md and follow it exactly. Plugin directory: $PLUGIN_DIR. UKCO_HOME: $UKCO_HOME. The CLI is: python3 $PLUGIN_DIR/scripts/ukco.py. Today is $(date +%Y-%m-%d)."

cd "$PLUGIN_DIR" || exit 1
echo "== weekly update $(date) ==" >"$LOG"
"$CLAUDE_BIN" -p "$PROMPT" \
  --add-dir "$UKCO_HOME" \
  --allowedTools "Read,Write,Edit,Glob,Grep,WebFetch,WebSearch,Bash(python3:*),Bash(claude plugin:*),Bash(cp:*),Bash(mkdir:*),Bash(date:*),mcp__claude_ai_Gmail__send_message" \
  >>"$LOG" 2>&1
rc=$?
echo "== exit $rc $(date) ==" >>"$LOG"

# keep the last 26 logs (~6 months)
ls -1t "$LOG_DIR"/*.log 2>/dev/null | tail -n +27 | while read -r f; do rm -f "$f"; done

# On a Starter / Pro plan, share what this run wrote with the other computers and Claude sessions (no-op otherwise).
python3 "$PLUGIN_DIR/scripts/ukco.py" cloud sync --all --quiet >/dev/null 2>&1 || true

if [ $rc -ne 0 ] || grep -q "UKCO_FAILED" "$LOG"; then
  notify "Weekly update failed or incomplete - see $LOG"
  exit 1
fi
exit 0
