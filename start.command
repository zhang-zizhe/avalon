#!/bin/sh
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null 2>&1; then
  case "${LANG:-en}" in
    zh*) echo "请先安装 Node.js 18 或更新版本 https://nodejs.org/" ;;
    *) echo "Install Node.js 18 or newer from https://nodejs.org/" ;;
  esac
  exit 1
fi
if [ "$(uname -s)" = Darwin ]; then
  (sleep 1 && open "http://localhost:${PORT:-1530}/") &
fi
exec node server.js
