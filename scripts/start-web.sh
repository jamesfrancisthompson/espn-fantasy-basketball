#!/bin/sh
set -eu
# Resolve the release once so every request from this process uses the same files.
root=$(cd web-current && pwd -P)
export COURTVIEW_WEB_REVISION=${root##*/}
exec ./bin/node "$root/scripts/serve-tailnet.mjs"
