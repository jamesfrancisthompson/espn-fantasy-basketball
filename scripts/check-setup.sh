#!/bin/sh
# Read the index, never execute code from a checkout being audited.
set -eu
cd "$(git rev-parse --show-toplevel)"
failed=0
require_file() {
    if ! git ls-files --stage -- "$1" | grep -q '^100[0-7]* ' ||
       [ "$(git cat-file -s ":$1")" -eq 0 ] || [ ! -s "$1" ] || [ -L "$1" ]; then
        echo "Missing workflow file: $1" >&2
        failed=1
    fi
}
for file in AGENTS.md README.md CODE_WORKFLOW.md openspec/config.yaml \
    .github/ISSUE_TEMPLATE/change.md .github/pull_request_template.md \
    .github/workflows/verify.yml .pre-commit-config.yaml scripts/verify.sh
do
    require_file "$file"
done
if ! git ls-files 'openspec/specs/*/spec.md' | grep -q .; then
    echo 'Missing OpenSpec baseline in openspec/specs' >&2
    failed=1
else
    git ls-files 'openspec/specs/*/spec.md' | while IFS= read -r spec; do
        require_file "$spec"
        [ "$failed" -eq 0 ] || exit 1
    done || failed=1
fi
if git ls-files --error-unmatch pyproject.toml >/dev/null 2>&1; then
    require_file uv.lock
fi
if ! git show :.github/workflows/verify.yml 2>/dev/null | grep -q 'scripts/verify.sh'; then
    echo 'CI must run scripts/verify.sh' >&2
    failed=1
fi
if ! git show :.pre-commit-config.yaml 2>/dev/null | grep -q 'gitleaks'; then
    echo 'Configure a staged Gitleaks check' >&2
    failed=1
fi
exit "$failed"
