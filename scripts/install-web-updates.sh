#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")/.."
host="$HOME/Library/Application Support/Courtview"
agents="$HOME/Library/LaunchAgents"
domain="gui/$(id -u)"
site=com.courtview.tailnet
updates=com.courtview.web-update
test -f "$agents/$site.plist" && test -r "$host/tailnet-site.json" || {
  echo "Install the private site with scripts/install-tailnet.sh first." >&2
  exit 1
}
stage=$(mktemp -d "$host/.web-install-XXXXXX")
trap 'rm -rf "$stage"' EXIT
for script in start-web.sh update-web.mjs; do
  install -m 700 "scripts/$script" "$stage/$script"
  mv -f "$stage/$script" "$host/bin/$script"
done
if [ ! -L "$host/web-current" ]; then ln -s "$host/app" "$host/web-current"; fi
if [ ! -L "$host/web-previous" ]; then ln -s "$host/app" "$host/web-previous"; fi

# Preserve the site's existing working directory, label and KeepAlive settings.
cp "$agents/$site.plist" "$stage/$site.plist"
plutil -replace ProgramArguments -xml '<array/>' "$stage/$site.plist"
plutil -insert ProgramArguments.0 -string /bin/sh "$stage/$site.plist"
plutil -insert ProgramArguments.1 -string "$host/bin/start-web.sh" "$stage/$site.plist"
agent="$stage/$updates.plist"
plutil -create xml1 "$agent"
plutil -insert Label -string "$updates" "$agent"
plutil -insert ProgramArguments -xml '<array/>' "$agent"
plutil -insert ProgramArguments.0 -string "$host/bin/node" "$agent"
plutil -insert ProgramArguments.1 -string "$host/bin/update-web.mjs" "$agent"
plutil -insert WorkingDirectory -string "$host" "$agent"
plutil -insert RunAtLoad -bool YES "$agent"
plutil -insert StartInterval -integer 300 "$agent"
plutil -insert EnvironmentVariables -xml '<dict/>' "$agent"
plutil -insert EnvironmentVariables.PATH -string "$host/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin" "$agent"
plutil -insert StandardOutPath -string "$host/web-update.log" "$agent"
plutil -insert StandardErrorPath -string "$host/web-update.log" "$agent"
plutil -lint "$agent" "$stage/$site.plist"
for label in "$site" "$updates"; do
  if ! cmp -s "$stage/$label.plist" "$agents/$label.plist"; then
    if launchctl print "$domain/$label" >/dev/null 2>&1; then
      launchctl bootout "$domain/$label"
      # bootout can return while print still sees the departing service.
      remaining=30
      while launchctl print "$domain/$label" >/dev/null 2>&1; do
        if [ "$remaining" -eq 0 ]; then echo "Timed out unloading $label" >&2; exit 1; fi
        remaining=$((remaining - 1))
        sleep 1
      done
    fi
    mv -f "$stage/$label.plist" "$agents/$label.plist"
  fi
  if ! launchctl print "$domain/$label" >/dev/null 2>&1; then launchctl bootstrap "$domain" "$agents/$label.plist"; fi
done
