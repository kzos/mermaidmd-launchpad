#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
HOST="${MDV_HOST:-127.0.0.1}"
PORT="${MDV_PORT:-4173}"
FPS="${MDV_TERMINAL_FPS:-30}"
ZOOM="${MDV_TERMINAL_ZOOM:-100}"
TERMINAL_BROWSER="${MDV_TERMINAL_BROWSER:-carbonyl}"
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
  echo "Error: curl is required by scripts/start-terminal.sh." >&2
  exit 1
fi

if [ "$TERMINAL_BROWSER" = "carbonyl" ] && ! command -v carbonyl >/dev/null 2>&1; then
  echo "Error: carbonyl is not installed. Install it or set MDV_TERMINAL_BROWSER." >&2
  exit 1
fi

if command -v wezterm >/dev/null 2>&1; then
  frontend_raw="$(wezterm show-config --lua 2>/dev/null | grep -oE 'front_end[[:space:]]*=[[:space:]]*\"[^\"]+\"' | head -n 1 || true)"
  if [ -n "$frontend_raw" ]; then
    frontend="$(printf "%s" "$frontend_raw" | sed -E 's/.*\"([^\"]+)\"/\1/')"
    echo "WezTerm front_end: $frontend"
  else
    echo "WezTerm front_end: default (typically WebGpu unless configured otherwise)"
  fi
fi

bash "$ROOT_DIR/scripts/setup-mermaid-asset.sh" >/dev/null

SERVER_LOG="$(mktemp)"
SERVER_PID=""
FALLBACK_HTML=""

cleanup() {
  if [ -n "$SERVER_PID" ] && kill -0 "$SERVER_PID" 2>/dev/null; then
    kill "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
  rm -f "$SERVER_LOG"
  if [ -n "$FALLBACK_HTML" ]; then
    rm -f "$FALLBACK_HTML"
  fi
}
trap cleanup EXIT

run_terminal_browser() {
  local url="$1"
  echo "Launching $TERMINAL_BROWSER for $url"

  if [ "$TERMINAL_BROWSER" = "carbonyl" ]; then
    CARBONYL_FLAGS="${MDV_CARBONYL_FLAGS:---disable-gpu --disable-gpu-compositing --disable-smooth-scrolling --disable-lcd-text}"
    # Split user-provided flags and recover common line-wrap splits such as:
    # --disable-smooth-
    #   scrolling  -> --disable-smooth-scrolling
    # shellcheck disable=SC2206
    raw_flags=($CARBONYL_FLAGS)
    EXTRA_FLAGS=()
    i=0
    while [ "$i" -lt "${#raw_flags[@]}" ]; do
      token="${raw_flags[$i]}"
      next_index=$((i + 1))

      if [[ "$token" == *- ]] && [ "$next_index" -lt "${#raw_flags[@]}" ]; then
        next_token="${raw_flags[$next_index]}"
        if [[ "$next_token" != -* ]]; then
          token="${token}${next_token}"
          i=$((i + 1))
        fi
      fi

      if [[ "$token" == -* ]]; then
        EXTRA_FLAGS+=("$token")
      else
        echo "Warning: ignoring invalid carbonyl flag token: $token" >&2
      fi

      i=$((i + 1))
    done

    carbonyl --fps="$FPS" --zoom="$ZOOM" "${EXTRA_FLAGS[@]}" "$url"
  else
    "$TERMINAL_BROWSER" "$url"
  fi
}

MDV_TERMINAL_MODE=1 node "$ROOT_DIR/src/cli.js" serve "$MARKDOWN_FILE" --host "$HOST" --port "$PORT" >"$SERVER_LOG" 2>&1 &
SERVER_PID=$!

READY=0
for _ in $(seq 1 100); do
  if curl -sf "http://$HOST:$PORT/" >/dev/null; then
    READY=1
    break
  fi

  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    break
  fi

  sleep 0.1
done

if [ "$READY" -eq 1 ]; then
  run_terminal_browser "http://$HOST:$PORT/"
  exit 0
fi

echo "Falling back to file-based terminal view (server mode unavailable)." >&2
cat "$SERVER_LOG" >&2

FALLBACK_HTML="$(mktemp --suffix=.html)"
MDV_TERMINAL_MODE=1 node "$ROOT_DIR/src/cli.js" view "$MARKDOWN_FILE" -o "$FALLBACK_HTML" >/dev/null
run_terminal_browser "file://$FALLBACK_HTML"
