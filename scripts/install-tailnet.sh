#!/bin/sh
set -eu
set -o pipefail
umask 077
cd "$(dirname "$0")/.."
host="$HOME/Library/Application Support/Courtview"
node="$host/bin/node"
agent="$HOME/Library/LaunchAgents/com.courtview.tailnet.plist"
label=com.courtview.tailnet
domain="gui/$(id -u)"
ts=${TAILSCALE_BIN:-/usr/local/bin/tailscale}
# Only attach an unused port or update our existing mapping. Preserve other services.
"$ts" serve status --json | "$node" -e '
  const config = JSON.parse(require("node:fs").readFileSync(0,"utf8")) ?? {};
  const port = "8789";
  for (const [key,allow] of Object.entries(config.AllowFunnel ?? {}))
    if (key.endsWith(":"+port) && allow) throw Error("This port is public. Refusing to use it.");
  if (!config.TCP?.[port] && !Object.keys(config.Web ?? {}).some(k => k.endsWith(":"+port))) process.exit(0);
  const routes = Object.entries(config.Web ?? {}).filter(([k]) => k.endsWith(":"+port));
  if (routes.length !== 1 || !config.TCP?.[port]?.HTTP || Object.keys(routes[0][1].Handlers).length !== 1 ||
    routes[0][1].Handlers["/"]?.Proxy !== "http://127.0.0.1:19880") throw Error("Port 8789 already has another route.");
'
"$ts" status --json | "$node" --env-file="$host/league.env" -e '
  const fs = require("node:fs");
  const status = JSON.parse(fs.readFileSync(0,"utf8"));
  const login = status.User?.[status.Self?.UserID]?.LoginName;
  const leagueId = process.env.ESPN_LEAGUE_ID, teamId = process.env.ESPN_TEAM_ID;
  if (!login || status.BackendState !== "Running" || !/^\d+$/.test(leagueId) || !/^\d+$/.test(teamId))
    throw Error("Sign in to Tailscale and configure Courtview league and team IDs first.");
  fs.writeFileSync(process.argv[1],JSON.stringify({login,leagueId,teamId}),{mode:0o600});
' "$host/tailnet-site.new"
mv -f "$host/tailnet-site.new" "$host/tailnet-site.json"
mkdir -p "$host/app/dist/fonts" "$host/app/ios/Courtview/Assets.xcassets/AppIcon.appiconset" "$host/app/scripts"
rsync -a dist/*.js dist/styles.css dist/courtview.svg "$host/app/dist/"
rsync -a dist/fonts/spectral-*.ttf "$host/app/dist/fonts/"
rsync -aR ios/Courtview/Interface.html ios/Courtview/Assets.xcassets/AppIcon.appiconset/Courtview.png scripts/serve-tailnet.mjs "$host/app/"
if [ ! -e "$agent" ]; then
  plutil -create xml1 "$agent"
  plutil -insert Label -string "$label" "$agent"
  plutil -insert ProgramArguments -xml '<array/>' "$agent"
  plutil -insert ProgramArguments.0 -string "$node" "$agent"
  plutil -insert ProgramArguments.1 -string "$host/app/scripts/serve-tailnet.mjs" "$agent"
  plutil -insert WorkingDirectory -string "$host" "$agent"
  plutil -insert KeepAlive -bool YES "$agent"
  plutil -insert StandardErrorPath -string "$host/tailnet.log" "$agent"
fi
plutil -lint "$agent"
if launchctl print "$domain/$label" >/dev/null 2>&1; then
  launchctl kickstart -k "$domain/$label"
else
  launchctl bootstrap "$domain" "$agent"
fi
"$ts" serve --bg --http=8789 http://127.0.0.1:19880
sh scripts/install-web-updates.sh
