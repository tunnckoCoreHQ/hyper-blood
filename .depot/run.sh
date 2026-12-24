#!/usr/bin/env bash
# Runs a command of a job, and keeps what an issue about its failure needs.
#
#   run.sh <command>...   runs it. When it fails, $RUNNER_TEMP/failure.txt gets the command on the
#                         first line, and then its first errors.
#   run.sh failure        writes that file into the output `failure`, in base64
set -uo pipefail

if [ "$*" = failure ]; then
  if [ -f "$RUNNER_TEMP/failure.txt" ]; then
    echo "failure=$(base64 -w 0 "$RUNNER_TEMP/failure.txt")" >> "$GITHUB_OUTPUT"
  fi
  exit
fi

log=$(mktemp)
"$@" 2>&1 | tee "$log"
status=${PIPESTATUS[0]}

if [ "$status" -ne 0 ]; then
  errors=$(grep -v 'advice lint' "$log" | grep -iE -A 6 'error|rejected|refused|warning lint|fail|trap' | head -n 40)
  printf '%s\n%s\n' "$*" "${errors:-$(tail -n 40 "$log")}" | cut -c 1-300 > "$RUNNER_TEMP/failure.txt"
fi
exit "$status"
