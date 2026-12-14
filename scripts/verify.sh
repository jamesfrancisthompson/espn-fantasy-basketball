#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
sh scripts/check-setup.sh
openspec validate --all --strict --no-interactive
git diff --check
git diff --cached --check
gitleaks git --pre-commit --staged --redact --no-banner
uv sync --locked
node --test
