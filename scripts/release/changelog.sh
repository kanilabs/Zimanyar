#!/usr/bin/env bash
# Add the section of a new version to CHANGELOG.md, from the commits since the last tag. The sections
# already there are left as they are, because their wording is edited by hand.
#
#   scripts/release/changelog.sh X.Y.Z [CHANGELOG.md]
set -euo pipefail
version="${1:?usage: changelog.sh X.Y.Z [CHANGELOG.md]}"
changelog="${2:-CHANGELOG.md}"
root="$(cd "$(dirname "$0")/../.." && pwd)"

if grep -qF "## [$version]" "$changelog"; then
  echo "changelog: $changelog already has a section for $version" >&2
  exit 1
fi
uv run --frozen --project "$root" git-cliff --config "$root/cliff.toml" --unreleased --tag "v$version" --prepend "$changelog"
