#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

# Ventana propia (Electron) si está instalada. Para volver a la ventana del
# navegador: NEXUS_LUNAR_VENTANA=navegador ./iniciar_nexus_lunar.sh
ELECTRON_BIN="node_modules/electron/dist/electron"
if [ "${NEXUS_LUNAR_VENTANA:-electron}" != "navegador" ] && [ -x "$ELECTRON_BIN" ]; then
  exec "$ELECTRON_BIN" . "$@"
fi

URL="http://127.0.0.1:4318"
APP_PROFILE_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/nexus-lunar/app-window-profile"

is_running() {
  node -e "fetch('${URL}/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))" >/dev/null 2>&1
}

open_app_window() {
  mkdir -p "$APP_PROFILE_DIR"
  for bin in vivaldi vivaldi-stable chromium chromium-browser brave-browser google-chrome microsoft-edge; do
    if command -v "$bin" >/dev/null 2>&1; then
      "$bin" --user-data-dir="$APP_PROFILE_DIR" --app="$URL" --new-window >/dev/null 2>&1 &
      return 0
    fi
  done
  if command -v firefox >/dev/null 2>&1; then
    firefox --new-window "$URL" >/dev/null 2>&1 &
    return 0
  fi
  if command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$URL" >/dev/null 2>&1 &
  fi
}

if is_running; then
  echo "Nexus Lunar ya está activo en ${URL}. Abriendo ventana..."
  open_app_window
  exit 0
fi

mkdir -p data/logs
echo "Iniciando Nexus Lunar en ${URL}..."
node src/index.js &
SERVER_PID=$!

for _ in $(seq 1 30); do
  if is_running; then
    open_app_window
    break
  fi
  sleep 0.25
done

trap 'kill "$SERVER_PID" 2>/dev/null || true' INT TERM
wait "$SERVER_PID"
