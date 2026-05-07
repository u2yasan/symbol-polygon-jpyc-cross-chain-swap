#!/usr/bin/env bash

set -euo pipefail

repo_root="$(cd "$(dirname "$0")/.." && pwd)"
classifier="${repo_root}/scripts/classify-ci-changes.sh"
tmpdir="$(mktemp -d)"
trap 'rm -rf "${tmpdir}"' EXIT

assert_output() {
  local output_path="$1"
  local expected_fast="$2"
  local expected_e2e="$3"
  local expected_docs="$4"

  if ! grep -qx "run_fast=${expected_fast}" "${output_path}"; then
    echo "unexpected run_fast output" >&2
    cat "${output_path}" >&2
    exit 1
  fi

  if ! grep -qx "run_e2e_local=${expected_e2e}" "${output_path}"; then
    echo "unexpected run_e2e_local output" >&2
    cat "${output_path}" >&2
    exit 1
  fi

  if ! grep -qx "run_docs=${expected_docs}" "${output_path}"; then
    echo "unexpected run_docs output" >&2
    cat "${output_path}" >&2
    exit 1
  fi
}

run_case() {
  local file_path="$1"
  local file_contents="$2"
  local expected_fast="$3"
  local expected_e2e="$4"
  local expected_docs="$5"

  printf '%s\n' "${file_contents}" > "${file_path}"
  git add "${file_path}"
  git commit -m "test case for ${file_path}" >/dev/null

  local head_sha
  local base_sha
  head_sha="$(git rev-parse HEAD)"
  base_sha="$(git rev-parse HEAD^)"

  local output_path="${tmpdir}/output.txt"
  : > "${output_path}"
  bash "${classifier}" "${base_sha}" "${head_sha}" "${output_path}"
  assert_output "${output_path}" "${expected_fast}" "${expected_e2e}" "${expected_docs}"
}

cd "${tmpdir}"
git init >/dev/null
git config user.name "CI Classifier Test"
git config user.email "ci-classifier@example.com"

mkdir -p docs src/test/docs src/app
mkdir -p .github/workflows .github/actions/setup-node-npm
printf 'base\n' > README.md
printf 'base\n' > docs/polygon-runbook.md
printf 'base\n' > src/test/docs/watch-status-docs.spec.ts
printf 'base\n' > src/app/run-watchers.ts
printf 'base\n' > .github/workflows/ci.yml
printf 'base\n' > .github/actions/setup-node-npm/action.yml
git add .
git commit -m "initial" >/dev/null

run_case "README.md" "docs only change" true false true
run_case "src/app/run-watchers.ts" "implementation change" true true false
run_case "docs/polygon-runbook.md" "runbook change" true false true
run_case ".github/workflows/ci.yml" "workflow only change" true false false
run_case ".github/actions/setup-node-npm/action.yml" "composite action only change" true false false
run_case "scripts-placeholder.tmp" "unmatched change" true false false

printf '{\n  "ok": true,\n  "test": "classify-ci-changes"\n}\n'
