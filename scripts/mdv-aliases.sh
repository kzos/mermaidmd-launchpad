#!/usr/bin/env bash
# Source this file from ~/.zshrc or ~/.bashrc to enable mdv shortcuts.

if [ -n "${BASH_SOURCE[0]-}" ]; then
  __mdv_alias_source="${BASH_SOURCE[0]}"
elif [ -n "${ZSH_VERSION-}" ]; then
  __mdv_alias_source="${(%):-%N}"
else
  __mdv_alias_source="$0"
fi

__mdv_alias_dir="$(cd "$(dirname "$__mdv_alias_source")" && pwd)"
__mdv_root="$(cd "$__mdv_alias_dir/.." && pwd)"

mdvb() {
  bash "$__mdv_root/scripts/start-browser.sh" "$@"
}

mdvt() {
  bash "$__mdv_root/scripts/start-terminal.sh" "$@"
}

alias mdb="mdvb"
alias mdt="mdvt"
