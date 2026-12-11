#!/data/data/com.termux/files/usr/bin/bash
# SYNTH.PAYPAL SYNC — Installer (idempotent, Termux/Android). Platzhalter paypal-sync/SYNTH.PAYPAL SYNC werden von new-app.sh ersetzt.
set -Eeuo pipefail
SLUG="paypal-sync"; NAME="SYNTH.PAYPAL SYNC"
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENVP="SYNTH_$(echo "$SLUG" | tr 'a-z-' 'A-Z_')"
APP_DIR="$(eval echo \${${ENVP}_APP_DIR:-$HOME/synth/apps/$SLUG})"
BIN_DIR="$HOME/.local/bin"; START=0; [ "${1:-}" = "--start" ] && START=1
say(){ printf '  %s\n' "$*"; }
echo "== $NAME · Installation =="
command -v node >/dev/null 2>&1 || { echo "FEHLER: node fehlt (pkg install nodejs)"; exit 1; }
say "node: $(node -v)"
mkdir -p "$APP_DIR"
for d in src web scripts demo tests docs; do [ -d "$SRC/$d" ] && { mkdir -p "$APP_DIR/$d"; cp -R "$SRC/$d/." "$APP_DIR/$d/"; }; done
for f in synth-app.yaml config.example.json README.md BLUEPRINT.md SECURITY.md CHANGELOG.md THIRD_PARTY_NOTICES.md; do [ -f "$SRC/$f" ] && cp "$SRC/$f" "$APP_DIR/"; done
chmod +x "$APP_DIR/scripts/synth-$SLUG" 2>/dev/null || true
mkdir -p "$BIN_DIR"; ln -sf "$APP_DIR/scripts/synth-$SLUG" "$BIN_DIR/synth-$SLUG"
say "installiert: $APP_DIR"; say "CLI: $BIN_DIR/synth-$SLUG"
node -e "require('$APP_DIR/src/server.js')" >/dev/null 2>&1 && say "syntax: OK" || { echo "FEHLER: Syntax"; exit 1; }
if [ "$START" = 1 ]; then "$APP_DIR/scripts/synth-$SLUG" start; else echo " → synth-$SLUG start  (dann Browser für Setup)"; fi
