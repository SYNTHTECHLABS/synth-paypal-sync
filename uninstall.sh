#!/data/data/com.termux/files/usr/bin/bash
# SYNTH.PAYPAL SYNC — Uninstall (nur Programm; --purge löscht auch Nutzerdaten).
set -Eeuo pipefail
SLUG="paypal-sync"
ENVP="SYNTH_$(echo "$SLUG" | tr 'a-z-' 'A-Z_')"
APP_DIR="$(eval echo \${${ENVP}_APP_DIR:-$HOME/synth/apps/$SLUG})"
DATA_DIR="$(eval echo \${${ENVP}_DATA_DIR:-$HOME/.local/share/synth/$SLUG})"
CONFIG_DIR="$(eval echo \${${ENVP}_CONFIG_DIR:-$HOME/.config/synth/$SLUG})"
BIN="$HOME/.local/bin/synth-$SLUG"; PURGE=0; [ "${1:-}" = "--purge" ] && PURGE=1
[ -x "$APP_DIR/scripts/synth-$SLUG" ] && "$APP_DIR/scripts/synth-$SLUG" stop 2>/dev/null || true
rm -f "$BIN"; rm -rf "$APP_DIR"; echo "Programm entfernt: $APP_DIR"
if [ "$PURGE" = 1 ]; then rm -rf "$DATA_DIR" "$CONFIG_DIR"; echo "Nutzerdaten entfernt."; else echo "Nutzerdaten behalten: $DATA_DIR , $CONFIG_DIR (--purge löscht sie)"; fi
