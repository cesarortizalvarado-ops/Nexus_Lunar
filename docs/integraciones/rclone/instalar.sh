#!/usr/bin/env bash
# Instala la sincronización de AsistentePersonal con Google Drive.
# Requisito: haber creado el remoto "gdrive" con `rclone config` (ver DRIVE_KUBUNTU.md).
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
LOCAL="$HOME/AsistentePersonal"

rclone listremotes | grep -qx 'gdrive:' || { echo "Falta el remoto gdrive. Corre primero: rclone config"; exit 1; }
mkdir -p "$LOCAL" "$HOME/.cache" "$HOME/.config/systemd/user"
rclone mkdir gdrive:AsistentePersonal

if [ ! -d "$HOME/.cache/rclone/bisync" ] || [ -z "$(ls -A "$HOME/.cache/rclone/bisync" 2>/dev/null)" ]; then
  echo "Primera sincronización (puede tardar un poco)…"
  rclone bisync gdrive:AsistentePersonal "$LOCAL" --resync --create-empty-src-dirs --drive-skip-gdocs
fi

cp "$DIR/nexus-drive-sync.service" "$DIR/nexus-drive-sync.timer" "$HOME/.config/systemd/user/"
systemctl --user daemon-reload
systemctl --user enable --now nexus-drive-sync.timer
echo "Listo. Carpeta local: $LOCAL"
systemctl --user list-timers nexus-drive-sync.timer --no-pager
