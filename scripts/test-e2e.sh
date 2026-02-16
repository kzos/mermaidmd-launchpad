#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
TMP_DIR="$(mktemp -d)"
SAMPLE_MD="$TMP_DIR/sample.md"
BUILD_HTML="$TMP_DIR/build.html"
VIEW_HTML="$TMP_DIR/view.html"
STDOUT_HTML="$TMP_DIR/stdout.html"
OPEN_FALLBACK_HTML="$TMP_DIR/open-fallback.html"
OPEN_FALLBACK_STDERR="$TMP_DIR/open-fallback.stderr"
TERMINAL_VIEW_HTML="$TMP_DIR/terminal-view.html"
TERMINAL_BROWSER_STUB="$TMP_DIR/terminal-browser-stub.sh"
TERMINAL_BROWSER_ARGS="$TMP_DIR/terminal-browser-args.txt"
STARTUP_STDOUT="$TMP_DIR/startup.stdout"
STARTUP_STDERR="$TMP_DIR/startup.stderr"
BROWSER_START_STDOUT="$TMP_DIR/browser-start.stdout"
BROWSER_START_STDERR="$TMP_DIR/browser-start.stderr"
ALIASES_INSTALL_STDOUT="$TMP_DIR/aliases-install.stdout"
ALIASES_RC_FILE="$TMP_DIR/test-shell.rc"
NODE_BIN="$(command -v node)"

cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

bash "$ROOT_DIR/scripts/setup-mermaid-asset.sh" >/dev/null

cat > "$SAMPLE_MD" <<'EOF'
# Demo Title

Markdown viewer smoke test with **bold** text.

> This is a blockquote.

- one
- two

```mermaid
graph TD
    Start --> Done
```
EOF

cat > "$TERMINAL_BROWSER_STUB" <<EOF
#!/usr/bin/env bash
set -euo pipefail
printf "%s\n" "\$*" > "$TERMINAL_BROWSER_ARGS"
EOF
chmod +x "$TERMINAL_BROWSER_STUB"

node "$ROOT_DIR/src/cli.js" build "$SAMPLE_MD" -o "$BUILD_HTML" --title "Build Test"
test -f "$BUILD_HTML"
rg -n "Demo Title" "$BUILD_HTML" >/dev/null
rg -n "class=\"mermaid\"" "$BUILD_HTML" >/dev/null
rg -n "mermaid.initialize" "$BUILD_HTML" >/dev/null
rg -n "Start --&gt; Done" "$BUILD_HTML" >/dev/null

node "$ROOT_DIR/src/cli.js" view "$SAMPLE_MD" -o "$VIEW_HTML" --title "View Test"
test -f "$VIEW_HTML"
rg -n "View Test" "$VIEW_HTML" >/dev/null
rg -n "blockquote" "$VIEW_HTML" >/dev/null
rg -n "<ul>" "$VIEW_HTML" >/dev/null

node "$ROOT_DIR/src/cli.js" \
  view "$SAMPLE_MD" \
  -o "$TERMINAL_VIEW_HTML" \
  --terminal \
  --terminal-browser "$TERMINAL_BROWSER_STUB"
test -f "$TERMINAL_VIEW_HTML"
test -f "$TERMINAL_BROWSER_ARGS"
rg -n "^file://" "$TERMINAL_BROWSER_ARGS" >/dev/null
rg -n "theme: \"neutral\"" "$TERMINAL_VIEW_HTML" >/dev/null

# Simulate an environment without opener commands and ensure --open degrades cleanly.
PATH="$TMP_DIR/nonexistent-path" "$NODE_BIN" "$ROOT_DIR/src/cli.js" \
  view "$SAMPLE_MD" \
  -o "$OPEN_FALLBACK_HTML" \
  --open \
  2> "$OPEN_FALLBACK_STDERR"
test -f "$OPEN_FALLBACK_HTML"
rg -n "Could not open browser automatically" "$OPEN_FALLBACK_STDERR" >/dev/null

node "$ROOT_DIR/src/cli.js" view "$SAMPLE_MD" --stdout > "$STDOUT_HTML"
test -f "$STDOUT_HTML"
rg -n "Demo Title" "$STDOUT_HTML" >/dev/null
rg -n "class=\"mermaid\"" "$STDOUT_HTML" >/dev/null
rg -n "mermaid.initialize" "$STDOUT_HTML" >/dev/null

MDV_TERMINAL_BROWSER=/bin/echo \
  MDV_PORT=4297 \
  bash "$ROOT_DIR/scripts/start-terminal.sh" "$SAMPLE_MD" >"$STARTUP_STDOUT" 2>"$STARTUP_STDERR"
rg -n "^(file|http)://" "$STARTUP_STDOUT" >/dev/null

MDV_BROWSER_OPEN=0 \
  MDV_BROWSER_PORT=4301 \
  bash "$ROOT_DIR/scripts/start-browser.sh" "$SAMPLE_MD" >"$BROWSER_START_STDOUT" 2>"$BROWSER_START_STDERR"
rg -n "Browser viewer ready at|Viewer HTML:" "$BROWSER_START_STDOUT" >/dev/null

printf "export EXISTING=1\n" > "$ALIASES_RC_FILE"
MDV_RC_FILE="$ALIASES_RC_FILE" bash "$ROOT_DIR/scripts/install-aliases.sh" >"$ALIASES_INSTALL_STDOUT"
rg -n "# >>> mdv aliases >>>" "$ALIASES_RC_FILE" >/dev/null
rg -n "source \"$ROOT_DIR/scripts/mdv-aliases.sh\"" "$ALIASES_RC_FILE" >/dev/null

# Installer should be idempotent.
MDV_RC_FILE="$ALIASES_RC_FILE" bash "$ROOT_DIR/scripts/install-aliases.sh" >/dev/null
test "$(rg -n "# >>> mdv aliases >>>" "$ALIASES_RC_FILE" | wc -l | tr -d ' ')" = "1"

echo "E2E validation passed."
