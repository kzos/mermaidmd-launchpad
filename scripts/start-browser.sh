#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
HOST="${MDV_BROWSER_HOST:-0.0.0.0}"
PORT="${MDV_BROWSER_PORT:-4173}"
OPEN_IN_BROWSER="${MDV_BROWSER_OPEN:-1}"
MARKDOWN_INPUT="${1:-README.md}"

if [ -f "$MARKDOWN_INPUT" ]; then
  MARKDOWN_FILE="$MARKDOWN_INPUT"
elif [ -f "$ROOT_DIR/$MARKDOWN_INPUT" ]; then
  MARKDOWN_FILE="$ROOT_DIR/$MARKDOWN_INPUT"
else
  echo "Error: markdown file not found: $MARKDOWN_INPUT" >&2
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Error: node is not available in PATH." >&2
  exit 1
fi

if ! command -v curl >/dev/null 2>&1; then
  echo "Error: curl is required by scripts/start-browser.sh." >&2
  exit 1
fi

bash "$ROOT_DIR/scripts/setup-mermaid-asset.sh" >/dev/null

SERVER_LOG="$(mktemp)"
SERVER_PID=""

cleanup() {
  if [ -n "$SERVER_PID" ] && kill -0 "$SERVER_PID" 2>/dev/null; then
    kill "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
  rm -f "$SERVER_LOG"
}
trap cleanup EXIT

cmd=(node "$ROOT_DIR/src/cli.js" serve "$MARKDOWN_FILE" --host "$HOST" --port "$PORT")
if [ "$OPEN_IN_BROWSER" = "1" ]; then
  cmd+=(--open)
fi

"${cmd[@]}" >"$SERVER_LOG" 2>&1 &
SERVER_PID=$!

probe_host="$HOST"
if [ "$HOST" = "0.0.0.0" ]; then
  probe_host="127.0.0.1"
fi

READY=0
for _ in $(seq 1 100); do
  if curl -sf "http://$probe_host:$PORT/" >/dev/null; then
    READY=1
    break
  fi

  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    break
  fi

  sleep 0.1
done

if [ "$READY" -eq 1 ]; then
  echo "Browser viewer ready at http://$HOST:$PORT/"
  if [ "$HOST" = "0.0.0.0" ]; then
    local_ip="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '/src/ {for (i = 1; i <= NF; i++) if ($i == "src") {print $(i+1); exit}}' || true)"
    if [ -n "$local_ip" ]; then
      echo "LAN URL: http://$local_ip:$PORT/"
    fi
  fi

  if [ "$OPEN_IN_BROWSER" = "0" ]; then
    echo "Tip: set MDV_BROWSER_OPEN=1 to auto-open in desktop browser."
  fi

  wait "$SERVER_PID"
  exit 0
fi

echo "Falling back to file-based browser view (server mode unavailable)." >&2
cat "$SERVER_LOG" >&2

if [ "$OPEN_IN_BROWSER" = "1" ]; then
  node "$ROOT_DIR/src/cli.js" view "$MARKDOWN_FILE" --open
else
  node "$ROOT_DIR/src/cli.js" view "$MARKDOWN_FILE"
fi
