#!/bin/bash
# Install / remove / inspect the hourly mail-watch job (reads company email, updates ~/.ukco knowledge).
#   scripts/schedule-mailwatch.sh install [interval-seconds]   (default 3600 = hourly)
#   scripts/schedule-mailwatch.sh uninstall | status | run-now
set -u
PLUGIN_DIR="$(cd "$(dirname "$0")/.." && pwd)"
RUNNER="$PLUGIN_DIR/scripts/mailwatch-run.sh"
LABEL="com.ukco.mailwatch"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
UKCO_HOME="${UKCO_HOME:-$HOME/.ukco}"
ACTION="${1:-status}"
INTERVAL="${2:-3600}"
chmod +x "$RUNNER"

mac_install() {
  mkdir -p "$HOME/Library/LaunchAgents" "$UKCO_HOME/mailwatch/logs"
  cat >"$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>/bin/bash</string><string>$RUNNER</string></array>
  <key>StartInterval</key><integer>$INTERVAL</integer>
  <key>RunAtLoad</key><false/>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
    <key>UKCO_HOME</key><string>$UKCO_HOME</string>
  </dict>
  <key>StandardOutPath</key><string>$UKCO_HOME/mailwatch/logs/launchd.out</string>
  <key>StandardErrorPath</key><string>$UKCO_HOME/mailwatch/logs/launchd.err</string>
</dict>
</plist>
PL
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null
  launchctl bootstrap "gui/$(id -u)" "$PLIST" && echo "installed: every $INTERVAL s ($PLIST)"
  echo "If the Mac is asleep, launchd runs a missed interval when it wakes."
}

case "$ACTION" in
  install)
    if [ "$(uname)" = "Darwin" ]; then mac_install; else
      line="0 * * * * UKCO_HOME=$UKCO_HOME /bin/bash $RUNNER # $LABEL"
      (crontab -l 2>/dev/null | grep -v "$LABEL"; echo "$line") | crontab - && echo "cron installed: $line"
    fi ;;
  uninstall)
    if [ "$(uname)" = "Darwin" ]; then
      launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null; rm -f "$PLIST"; echo "removed $LABEL"
    else
      crontab -l 2>/dev/null | grep -v "$LABEL" | crontab -; echo "cron entry removed"
    fi ;;
  status)
    if [ "$(uname)" = "Darwin" ]; then
      launchctl print "gui/$(id -u)/$LABEL" 2>/dev/null | grep -E "state =|last exit|runs =|run interval" || echo "not installed"
    else
      crontab -l 2>/dev/null | grep "$LABEL" || echo "not installed"
    fi
    python3 "$PLUGIN_DIR/scripts/ukco.py" mailwatch state 2>/dev/null | grep -E "last_checked_at|seen_count|knowledge_dir"
    ls -1t "$UKCO_HOME/mailwatch/logs/"*.log 2>/dev/null | head -3 ;;
  run-now)
    /bin/bash "$RUNNER"; echo "exit $?; logs in $UKCO_HOME/mailwatch/logs" ;;
  *) echo "usage: $0 install [interval-seconds] | uninstall | status | run-now"; exit 2 ;;
esac
