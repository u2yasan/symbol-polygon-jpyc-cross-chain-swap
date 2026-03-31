#!/usr/bin/env bash

set -euo pipefail

base_sha="${1:-}"
head_sha="${2:-}"
output_path="${3:-}"
script_dir="$(cd "$(dirname "$0")" && pwd)"
rules_path="${script_dir}/classify-ci-changes-rules.tsv"
docs_patterns=()
e2e_local_patterns=()

matches_any_pattern() {
  local path="$1"
  shift

  local pattern
  for pattern in "$@"; do
    if [[ "${path}" == ${pattern} ]]; then
      return 0
    fi
  done

  return 1
}

load_patterns() {
  local target="$1"
  local rule_target
  local rule_pattern

  while IFS=$'\t' read -r rule_target rule_pattern; do
    [[ -z "${rule_target}" ]] && continue
    [[ "${rule_target}" != "${target}" ]] && continue
    case "${target}" in
      docs)
        docs_patterns+=("${rule_pattern}")
        ;;
      e2e_local)
        e2e_local_patterns+=("${rule_pattern}")
        ;;
    esac
  done < "${rules_path}"
}

if [[ -z "${output_path}" ]]; then
  echo "usage: classify-ci-changes.sh <base_sha> <head_sha> <output_path>" >&2
  exit 1
fi

if [[ -z "${base_sha}" || "${base_sha}" == "0000000000000000000000000000000000000000" ]]; then
  {
    echo "run_fast=true"
    echo "run_e2e_local=true"
    echo "run_docs=true"
  } >> "${output_path}"
  exit 0
fi

changed_files="$(git diff --name-only "${base_sha}" "${head_sha}")"

if [[ -z "${changed_files}" ]]; then
  {
    echo "run_fast=true"
    echo "run_e2e_local=false"
    echo "run_docs=false"
  } >> "${output_path}"
  exit 0
fi

run_fast=true
run_e2e_local=false
run_docs=false
docs_patterns=()
e2e_local_patterns=()

load_patterns "docs"
load_patterns "e2e_local"

while IFS= read -r path; do
  [[ -z "${path}" ]] && continue

  if matches_any_pattern "${path}" "${docs_patterns[@]}"; then
    run_docs=true
  fi

  if matches_any_pattern "${path}" "${e2e_local_patterns[@]}"; then
    run_e2e_local=true
  fi
done <<< "${changed_files}"

{
  echo "run_fast=${run_fast}"
  echo "run_e2e_local=${run_e2e_local}"
  echo "run_docs=${run_docs}"
} >> "${output_path}"
