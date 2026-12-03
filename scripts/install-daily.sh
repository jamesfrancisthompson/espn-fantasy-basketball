#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")/.."
host="$HOME/Library/Application Support/Courtview"
agent="$HOME/Library/LaunchAgents/com.courtview.daily.plist"
node_binary=${NODE_BINARY:-$(command -v node)}
"$node_binary" -e 'if (+process.versions.node.split(".")[0] < 24) process.exit(1)'
mkdir -p "$host/bin" "$host/app/scripts" "$host/app/dist" "$host/data" "$host/backups" "$(dirname "$agent")"
install -m 700 "$node_binary" "$host/bin/node.new"
mv -f "$host/bin/node.new" "$host/bin/node"
rsync -a scripts/*.mjs "$host/app/scripts/"
rsync -a dist/*.js "$host/app/dist/"
install -m 600 package.json "$host/app/package.json"
if [ ! -e "$host/league.env" ]; then
  install -m 600 scripts/league.env.example "$host/league.env"
fi
install -m 700 scripts/daily.sh "$host/daily.new"
mv -f "$host/daily.new" "$host/daily.sh"
if [ ! -e "$agent" ]; then
  plutil -create xml1 "$agent"
  plutil -insert Label -string com.courtview.daily "$agent"
  plutil -insert ProgramArguments -xml '<array><string>/bin/sh</string></array>' "$agent"
  plutil -insert ProgramArguments.1 -string "$host/daily.sh" "$agent"
  plutil -insert StandardOutPath -string "$host/daily.log" "$agent"
  plutil -insert StandardErrorPath -string "$host/daily.log" "$agent"
  plutil -insert StartCalendarInterval -xml '<dict><key>Hour</key><integer>6</integer><key>Minute</key><integer>15</integer></dict>' "$agent"
fi
plutil -lint "$agent"
domain="gui/$(id -u)"
if ! launchctl print "$domain/com.courtview.daily" >/dev/null 2>&1; then
  launchctl bootstrap "$domain" "$agent"
fi
