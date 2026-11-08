#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# ER-19 / OPS R-14 — the GitHub rulesets the release flow relies on. The owner
# runs this once (and again after changing it); it is never run by CI.
#
#   main            no force-push, no deletion, and the CI checks below must pass
#                   before a commit lands. Repository admins may bypass, so the
#                   owner can still push directly; --no-owner-bypass removes that.
#   v* tags         only repository admins may create, move or delete them — a
#                   v* tag starts a real npm release.
#   *@* tags        the per-package tags the release's tag job creates: anyone
#                   with write access (the workflow) may create one, nobody may
#                   move or delete one.
#
# Each ruleset is created, or updated in place when one with the same name
# exists. The script prints the plan and asks before changing anything.
#
# Usage: scripts/apply-repo-protection.sh [--repo owner/name] [--dry-run] [--yes]
#                                         [--require-windows] [--no-owner-bypass]
#   --dry-run          print the rulesets as JSON and exit
#   --yes              apply without asking
#   --require-windows  also require the `windows` CI job (once it is reliable, D7)
#   --no-owner-bypass  admins too must pass the checks on main
set -euo pipefail

REPO=""
DRY_RUN=0
ASSUME_YES=0
REQUIRE_WINDOWS=0
OWNER_BYPASS=1

while [ $# -gt 0 ]; do
  case "$1" in
    --repo) REPO="${2:?--repo needs owner/name}"; shift 2 ;;
    --dry-run) DRY_RUN=1; shift ;;
    --yes) ASSUME_YES=1; shift ;;
    --require-windows) REQUIRE_WINDOWS=1; shift ;;
    --no-owner-bypass) OWNER_BYPASS=0; shift ;;
    -h|--help) sed -n '2,25p' "$0"; exit 0 ;;
    *) echo "apply-repo-protection: unknown option $1" >&2; exit 2 ;;
  esac
done

command -v gh >/dev/null || { echo "apply-repo-protection: needs the GitHub CLI (gh)" >&2; exit 1; }
if [ -z "$REPO" ]; then
  REPO="$(gh repo view --json nameWithOwner --jq .nameWithOwner)"
fi

# The check-run names CI reports (ci.yml matrix, Node 24 leg and secret scan, codeql.yml).
CHECKS='"check (ubuntu-latest)", "check (macos-latest)", "node-24", "secret-scan", "Analyze (javascript-typescript)"'
if [ "$REQUIRE_WINDOWS" = 1 ]; then
  CHECKS="$CHECKS, \"windows\""
fi
CONTEXTS="$(printf '%s' "$CHECKS" | sed -E 's/"([^"]+)"/{"context": "\1"}/g')"

# Repository role 5 is "admin".
ADMIN_BYPASS='[{"actor_id": 5, "actor_type": "RepositoryRole", "bypass_mode": "always"}]'
if [ "$OWNER_BYPASS" = 1 ]; then MAIN_BYPASS="$ADMIN_BYPASS"; else MAIN_BYPASS='[]'; fi

main_ruleset() {
  cat <<JSON
{
  "name": "main protection",
  "target": "branch",
  "enforcement": "active",
  "bypass_actors": $MAIN_BYPASS,
  "conditions": { "ref_name": { "include": ["~DEFAULT_BRANCH"], "exclude": [] } },
  "rules": [
    { "type": "deletion" },
    { "type": "non_fast_forward" },
    { "type": "required_status_checks",
      "parameters": {
        "strict_required_status_checks_policy": false,
        "required_status_checks": [$CONTEXTS]
      } }
  ]
}
JSON
}

release_tag_ruleset() {
  cat <<JSON
{
  "name": "release tags",
  "target": "tag",
  "enforcement": "active",
  "bypass_actors": $ADMIN_BYPASS,
  "conditions": { "ref_name": { "include": ["refs/tags/v*"], "exclude": [] } },
  "rules": [
    { "type": "creation" },
    { "type": "update" },
    { "type": "deletion" },
    { "type": "non_fast_forward" }
  ]
}
JSON
}

package_tag_ruleset() {
  cat <<JSON
{
  "name": "package tags",
  "target": "tag",
  "enforcement": "active",
  "bypass_actors": [],
  "conditions": { "ref_name": { "include": ["refs/tags/*@*"], "exclude": [] } },
  "rules": [
    { "type": "update" },
    { "type": "deletion" },
    { "type": "non_fast_forward" }
  ]
}
JSON
}

RULESETS=(main_ruleset release_tag_ruleset package_tag_ruleset)

echo "Repository: $REPO"
echo "  main protection  no force-push or deletion; required checks: $CHECKS"
if [ "$OWNER_BYPASS" = 1 ]; then echo "                   (repository admins may bypass)"; fi
echo "  release tags     v* — only admins create, move or delete"
echo "  package tags     *@* — created by the release workflow, never moved or deleted"

if [ "$DRY_RUN" = 1 ]; then
  for build in "${RULESETS[@]}"; do "$build"; done
  exit 0
fi

if [ "$ASSUME_YES" != 1 ]; then
  printf 'Apply these rulesets to %s? [y/N] ' "$REPO"
  read -r answer
  case "$answer" in y|Y|yes) ;; *) echo "Nothing changed."; exit 0 ;; esac
fi

EXISTING="$(gh api "repos/$REPO/rulesets" --paginate --jq '.[] | "\(.id)\t\(.name)"')"
for build in "${RULESETS[@]}"; do
  body="$("$build")"
  name="$(printf '%s' "$body" | sed -n 's/^  "name": "\(.*\)",$/\1/p')"
  id="$(printf '%s\n' "$EXISTING" | awk -F'\t' -v n="$name" '$2 == n { print $1; exit }')"
  if [ -n "$id" ]; then
    printf '%s' "$body" | gh api --method PUT "repos/$REPO/rulesets/$id" --input - >/dev/null
    echo "updated  $name (#$id)"
  else
    printf '%s' "$body" | gh api --method POST "repos/$REPO/rulesets" --input - >/dev/null
    echo "created  $name"
  fi
done
