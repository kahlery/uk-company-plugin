#!/bin/bash
# Hourly mail-watch: reads company-related email (Gmail connector, read-only) and updates the compact
# knowledge store in $UKCO_HOME through ukco.py. Invoked by launchd (macOS) / cron (Linux) - see scripts/schedule-mailwatch.sh.
# It never sends email: the allowed tool list below has no send/reply/forward/draft and no web access.
set -u

PLUGIN_DIR="$(cd "$(dirname "$0")/.." && pwd)"
UKCO_HOME="${UKCO_HOME:-$HOME/.ukco}"
export UKCO_HOME
MW_DIR="$UKCO_HOME/mailwatch"
LOG_DIR="$MW_DIR/logs"
mkdir -p "$LOG_DIR"
LOG="$LOG_DIR/$(date +%Y-%m-%d_%H%M%S).log"
LOCK="$MW_DIR/run.lock"
MODEL="${UKCO_MAILWATCH_MODEL:-haiku}"
UKCO="python3 $PLUGIN_DIR/scripts/ukco.py"

notify() {
  local msg="${1//\"/\'}"
  if command -v osascript >/dev/null 2>&1; then
    osascript -e "display notification \"$msg\" with title \"uk-company mail-watch\"" >/dev/null 2>&1
  elif command -v notify-send >/dev/null 2>&1; then
    notify-send "uk-company mail-watch" "$msg"
  fi
}

# --- lock: never run two at once (stale after 2 hours or if the owner process is gone)
if ! mkdir "$LOCK" 2>/dev/null; then
  pid="$(cat "$LOCK/pid" 2>/dev/null || echo)"
  age=$(( $(date +%s) - $(stat -f %m "$LOCK" 2>/dev/null || stat -c %Y "$LOCK" 2>/dev/null || date +%s) ))
  if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null && [ "$age" -lt 7200 ]; then
    echo "$(date) another mail-watch run is active (pid $pid); skipping" >>"$LOG_DIR/skipped.txt"
    rm -f "$LOG"; exit 0
  fi
  rm -rf "$LOCK"; mkdir "$LOCK" || exit 1
fi
echo $$ >"$LOCK/pid"
trap 'rm -rf "$LOCK"' EXIT

CLAUDE_BIN="${CLAUDE_BIN:-}"
if [ -z "$CLAUDE_BIN" ]; then
  for c in "$HOME/.local/bin/claude" /opt/homebrew/bin/claude /usr/local/bin/claude; do
    if [ -x "$c" ]; then CLAUDE_BIN="$c"; break; fi
  done
fi
if [ -z "$CLAUDE_BIN" ]; then CLAUDE_BIN="$(command -v claude)"; fi
if [ -z "$CLAUDE_BIN" ]; then
  echo "claude CLI not found" >"$LOG"; notify "claude CLI not found - mail-watch did not run"; exit 1
fi

START="$(date +%Y-%m-%dT%H:%M:%S)"
PROMPT="Run the hourly uk-company mail-watch job now, unattended. Follow the procedure below exactly.
Plugin directory: $PLUGIN_DIR. UKCO_HOME: $UKCO_HOME. The CLI is: $UKCO
Now: $START (local time).

$(cat "$PLUGIN_DIR/skills/mail-watch/SKILL.md")"

ALLOWED="Read,Write,Edit,Glob,Grep,Bash(python3:*),mcp__claude_ai_Gmail__search_threads,mcp__claude_ai_Gmail__get_thread,mcp__claude_ai_Gmail__get_message"
DENIED="WebFetch,WebSearch,mcp__claude_ai_Gmail__send_message,mcp__claude_ai_Gmail__reply,mcp__claude_ai_Gmail__forward,mcp__claude_ai_Gmail__create_draft,mcp__claude_ai_Gmail__update_draft"

run_claude() {  # $@ = extra flags
  "$CLAUDE_BIN" -p "$PROMPT" "$@" \
    --add-dir "$UKCO_HOME" \
    --allowedTools "$ALLOWED" \
    --disallowedTools "$DENIED" \
    >>"$LOG" 2>&1
}

cd "$UKCO_HOME" || exit 1
echo "== mail-watch $(date) model=$MODEL ==" >"$LOG"
run_claude --model "$MODEL"
rc=$?
if [ $rc -ne 0 ] && grep -qiE "model.*(not found|invalid|unknown|not available|does not exist)|invalid model" "$LOG"; then
  echo "== model '$MODEL' rejected; retrying with the default model ==" >>"$LOG"
  run_claude; rc=$?
fi
echo "== exit $rc $(date) ==" >>"$LOG"

# keep the last 48 logs (~2 days of hourly runs)
ls -1t "$LOG_DIR"/*.log 2>/dev/null | tail -n +49 | while read -r f; do rm -f "$f"; done

NEW_ALERTS="$($UKCO mailwatch alerts --since "$START" 2>/dev/null)"
if [ -n "$NEW_ALERTS" ]; then
  n=$(printf '%s\n' "$NEW_ALERTS" | grep -c '^- ')
  first=$(printf '%s\n' "$NEW_ALERTS" | head -1 | cut -c23- | cut -c1-140)
  notify "$n new alert(s): $first - run: ukco mailwatch alerts"
fi

# On a Starter / Pro plan, share what this run wrote with the other computers and Claude sessions (no-op otherwise).
python3 "$PLUGIN_DIR/scripts/ukco.py" cloud sync --all --quiet >/dev/null 2>&1 || true

if [ $rc -ne 0 ] || grep -q "UKCO_FAILED" "$LOG"; then
  reason="$(grep -o 'UKCO_FAILED.*' "$LOG" | head -1 | cut -c1-120)"
  # notify on failure at most once every 12 hours to avoid hourly spam
  stamp="$MW_DIR/.last-failure-notice"
  if [ ! -f "$stamp" ] || [ $(( $(date +%s) - $(stat -f %m "$stamp" 2>/dev/null || stat -c %Y "$stamp") )) -gt 43200 ]; then
    notify "Mail-watch failed: ${reason:-exit $rc} - see $LOG"; touch "$stamp"
  fi
  exit 1
fi
exit 0
