#!/usr/bin/env bash
set -euo pipefail

LOG_FILE="${1:-.subtasks.log}"
shift || true

MESSAGE="${*:-}"
if [ -z "$MESSAGE" ]; then
  echo "usage: $0 [log_file] <message>" >&2
  exit 1
fi

SAFE_MESSAGE="${MESSAGE//|/\\|}"
printf "%s\n" "$SAFE_MESSAGE" >> "$LOG_FILE"
