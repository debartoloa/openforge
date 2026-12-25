#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
PORT=8080
URL="http://localhost:${PORT}/"

if command -v python3 >/dev/null 2>&1; then
  PY=python3
else
  PY=python
fi

echo "Avvio server locale OpenForge su ${URL}"
"$PY" -m http.server "$PORT" &
SERVER_PID=$!

trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT

read -r -p "Vuoi aprire OpenForge nel browser predefinito? (s/N): " OPEN_BROWSER
if [[ "${OPEN_BROWSER}" =~ ^[Ss]$ ]]; then
  if command -v open >/dev/null 2>&1; then
    open "$URL"
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$URL"
  fi
fi

echo "Server attivo (PID ${SERVER_PID}). Premi CTRL+C per terminare."
wait "$SERVER_PID"
