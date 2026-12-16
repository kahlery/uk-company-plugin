#!/bin/bash
# Install / remove / inspect the daily deadline reminder job.
#   scripts/schedule-reminders.sh install [hour 0-23]   (default: every day 08:00)
#   scripts/schedule-reminders.sh uninstall | status | run-now
set -u
PLUGIN_DIR="$(cd "$(dirname "$0")/.." && pwd)"
RUNNER="$PLUGIN_DIR/scripts/reminders-run.sh"
LABEL="com.ukco.reminders"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
UKCO_HOME="${UKCO_HOME:-$HOME/.ukco}"
ACTION="${1:-status}"
HOUR="${2:-8}"
chmod +x "$RUNNER"

mac_install() {
  mkdir -p "$HOME/Library/LaunchAgents" "$UKCO_HOME/reminders/logs"
  cat >"$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>/bin/bash</string><string>$RUNNER</string></array>
  <key>StartCalendarInterval</key>
  <dict><key>Hour</key><integer>$HOUR</integer><key>Minute</key><integer>0</integer></dict>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
    <key>UKCO_HOME</key><string>$UKCO_HOME</string>
  </dict>
  <key>StandardOutPath</key><string>$UKCO_HOME/reminders/logs/launchd.out</string>
  <key>StandardErrorPath</key><string>$UKCO_HOME/reminders/logs/launchd.err</string>
</dict>
</plist>
EOF
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null
  launchctl bootstrap "gui/$(id -u)" "$PLIST" && echo "installed: daily at $HOUR:00 ($PLIST)"
  echo "If the Mac is asleep at that time, launchd runs the job when it wakes."
}

case "$ACTION" in
  install)
    if [ "$(uname)" = "Darwin" ]; then mac_install; else
      line="0 $HOUR * * * UKCO_HOME=$UKCO_HOME /bin/bash $RUNNER # $LABEL"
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
      launchctl print "gui/$(id -u)/$LABEL" 2>/dev/null | grep -E "state|last exit|runs" || echo "not installed"
    else
      crontab -l 2>/dev/null | grep "$LABEL" || echo "not installed"
    fi
    ls -1t "$UKCO_HOME/reminders/logs/"*.log 2>/dev/null | head -3 ;;
  run-now)
    /bin/bash "$RUNNER"; echo "exit $?; logs in $UKCO_HOME/reminders/logs" ;;
  *) echo "usage: $0 install [hour] | uninstall | status | run-now"; exit 2 ;;
esac
