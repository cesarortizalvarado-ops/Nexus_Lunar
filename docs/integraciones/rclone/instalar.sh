#!/usr/bin/env bash
# Instala o actualiza la sincronización de AsistentePersonal con Google Drive.
# Requisito: haber creado el remoto "gdrive" con `rclone config` (ver DRIVE_KUBUNTU.md).
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
LOCAL="$HOME/AsistentePersonal"
FILTROS="$HOME/.config/rclone/nexus-filtros.txt"
OPCIONES=(--create-empty-src-dirs --compare size,modtime --drive-skip-gdocs)

rclone listremotes | grep -qx 'gdrive:' || { echo "Falta el remoto gdrive. Corre primero: rclone config"; exit 1; }
mkdir -p "$LOCAL" "$HOME/.cache" "$HOME/.config/systemd/user" "$HOME/.config/rclone"
rclone mkdir gdrive:AsistentePersonal

PRIMERA=no
if [ ! -d "$HOME/.cache/rclone/bisync" ] || [ -z "$(ls -A "$HOME/.cache/rclone/bisync" 2>/dev/null)" ]; then PRIMERA=si; fi

# Si cambian los filtros hay que volver a emparejar (--resync) una sola vez. Antes se
# hace una sincronización normal, para que lo movido o borrado no reaparezca.
if [ "$PRIMERA" = si ] || ! cmp -s "$DIR/nexus-filtros.txt" "$FILTROS"; then
  systemctl --user stop nexus-drive-sync.timer 2>/dev/null || true
  if [ "$PRIMERA" = no ]; then
    echo "Sincronización normal antes de cambiar los filtros…"
    systemctl --user start nexus-drive-sync.service
  fi
  cp "$DIR/nexus-filtros.txt" "$FILTROS"
  echo "Emparejando las dos carpetas (puede tardar un poco)…"
  rclone bisync gdrive:AsistentePersonal "$LOCAL" --resync "${OPCIONES[@]}" --filters-file "$FILTROS"
fi

cp "$DIR/nexus-drive-sync.service" "$DIR/nexus-drive-sync.timer" "$HOME/.config/systemd/user/"
systemctl --user daemon-reload
systemctl --user enable --now nexus-drive-sync.timer
echo "Listo. Carpeta local: $LOCAL"
systemctl --user list-timers nexus-drive-sync.timer --no-pager
