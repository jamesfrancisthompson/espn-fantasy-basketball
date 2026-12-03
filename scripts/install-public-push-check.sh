#!/bin/sh
# Install in Git's own hooks directory so switching branches keeps the check active.
set -eu
source_dir=$(CDPATH= cd -- "$(dirname -- "$0")/../.githooks" && pwd)
command -v node >/dev/null
command -v gitleaks >/dev/null || { echo 'Install Gitleaks v8 before setting up the push check.' >&2; exit 1; }
if git config --get core.hooksPath >/dev/null; then
    echo 'A custom hooks directory is active. Call the Courtview pre-push check from that hook.' >&2
    exit 1
fi
hooks=$(git rev-parse --path-format=absolute --git-path hooks)
mkdir -p "$hooks"
if [ -e "$hooks/pre-push" ] && ! grep -Fq '// Courtview public push check.' "$hooks/pre-push"; then
    echo 'An existing pre-push hook is installed. Chain the Courtview check from that hook.' >&2
    exit 1
fi
stage=$(mktemp -d "$hooks/courtview-install.XXXXXX")
trap 'rm -rf "$stage"' EXIT
install -m 644 "$source_dir/courtview-gitleaks.toml" "$stage/courtview-gitleaks.toml"
install -m 755 "$source_dir/pre-push" "$stage/pre-push"
mv -f "$stage/courtview-gitleaks.toml" "$hooks/courtview-gitleaks.toml"
mv -f "$stage/pre-push" "$hooks/pre-push"
