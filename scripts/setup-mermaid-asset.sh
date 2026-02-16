#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
DEST="$ROOT_DIR/assets/mermaid.min.js"
FORCE="${1:-}"

mkdir -p "$ROOT_DIR/assets"

if [ -f "$DEST" ] && [ "$FORCE" != "--force" ]; then
  echo "Mermaid bundle already present: $DEST"
  exit 0
fi

candidates=(
  "$HOME/.cursor-server/extensions"
  "$HOME/.vscode-server/extensions"
  "$HOME/.vscode/extensions"
)

for base in "${candidates[@]}"; do
  if [ ! -d "$base" ]; then
    continue
  fi

  candidate="$(find "$base" -type f -name "mermaid.min.js" 2>/dev/null | head -n 1 || true)"
  if [ -n "$candidate" ]; then
    cp "$candidate" "$DEST"
    echo "Copied Mermaid bundle from: $candidate"
    echo "Saved to: $DEST"
    exit 0
  fi
done

echo "Could not find a local mermaid.min.js bundle automatically." >&2
echo "Please place Mermaid at: $DEST" >&2
exit 1
