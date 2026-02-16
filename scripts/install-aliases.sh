#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ALIAS_FILE="$ROOT_DIR/scripts/mdv-aliases.sh"

if [ ! -f "$ALIAS_FILE" ]; then
  echo "Error: alias file missing at $ALIAS_FILE" >&2
  exit 1
fi

detect_rc_file() {
  if [ -n "${MDV_RC_FILE-}" ]; then
    printf "%s" "$MDV_RC_FILE"
    return
  fi

  shell_name="$(basename "${SHELL:-}")"
  case "$shell_name" in
    zsh) printf "%s/.zshrc" "$HOME" ;;
    bash) printf "%s/.bashrc" "$HOME" ;;
    *) printf "%s/.zshrc" "$HOME" ;;
  esac
}

RC_FILE="$(detect_rc_file)"
touch "$RC_FILE"

BEGIN_MARKER="# >>> mdv aliases >>>"
END_MARKER="# <<< mdv aliases <<<"

TMP_FILE="$(mktemp)"
awk -v begin="$BEGIN_MARKER" -v end="$END_MARKER" '
  $0 == begin {skip = 1; next}
  $0 == end {skip = 0; next}
  !skip {print}
' "$RC_FILE" >"$TMP_FILE"

{
  echo ""
  echo "$BEGIN_MARKER"
  echo "source \"$ALIAS_FILE\""
  echo "$END_MARKER"
} >>"$TMP_FILE"

mv "$TMP_FILE" "$RC_FILE"

echo "Installed mdv aliases into $RC_FILE"
echo "Run: source \"$RC_FILE\""
echo "Then use:"
echo "  mdvb <file.md>   # browser mode"
echo "  mdvt <file.md>   # terminal mode"
echo "  mdb <file.md>    # short alias for mdvb"
echo "  mdt <file.md>    # short alias for mdvt"
