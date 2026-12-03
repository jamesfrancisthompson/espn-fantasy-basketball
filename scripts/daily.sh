#!/bin/sh
set -eu
umask 077
cd "$HOME/Library/Application Support/Courtview"
node="./bin/node"
"$node" app/scripts/sync-espn.mjs --database courtview.sqlite --output data/season.json
stamp=$(date -u +%Y%m%dT%H%M%SZ)
backup=$(mktemp -d "backups/$stamp-XXXXXX")
sqlite3 -readonly courtview.sqlite ".timeout 5000" ".backup '$backup/courtview.sqlite'"
test "$(sqlite3 -readonly "$backup/courtview.sqlite" 'PRAGMA integrity_check;')" = ok
mkdir -p feeds
pair=$(mktemp -d 'feeds/pair-XXXXXX')
cp data/season.json data/schedule.json "$pair"
ln -s "$pair" "next-$$"
mv -fh "next-$$" published
echo "Published $stamp and verified $backup"
"$node" --env-file-if-exists=league.env app/scripts/scheduled-analysis.mjs
