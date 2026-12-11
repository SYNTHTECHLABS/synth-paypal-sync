#!/data/data/com.termux/files/usr/bin/bash
# SYNTH.PAYPAL SYNC — Smoke/MVP-Test (tool-frei, KEIN Netz; Demo-Modus).
# Beweist: Setup(Demo); Token-Gate (401); Dry-Run-Plan (toPush>0, skipped-Gründe);
# confirm-Gate (400 ohne confirm); Push im Demo-Modus = simuliert (pushed>0), kein Netzwerk.
set -u
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SERVER="$HERE/src/server.js"
TMP="$(mktemp -d "${TMPDIR:-$HOME/.cache}/pps-smoke.XXXXXX")"
export SYNTH_PAYPAL_SYNC_CONFIG_DIR="$TMP/config"
export SYNTH_PAYPAL_SYNC_DATA_DIR="$TMP/data"
PORT=$(node -e "const n=require('net');const s=n.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>console.log(p))})"); FAIL=0
pass(){ echo "  ✓ $*"; }; fail(){ echo "  ✗ $*"; FAIL=1; }
wait_port(){ for i in $(seq 1 30); do curl -s -m1 "http://127.0.0.1:$1/api/v1/health" >/dev/null 2>&1 && return 0; node -e "setTimeout(function(){},300)" 2>/dev/null; done; return 1; }
jget(){ node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{let v=JSON.parse(s);for(const k of process.argv[1].split('.'))v=v&&v[k];console.log(v==null?'':v)}catch(e){console.log('')}})" "$1"; }

echo "== SYNTH.PAYPAL SYNC Smoke =="; echo "tmp: $TMP"

# Start (Setup-Modus)
SYNTH_PAYPAL_SYNC_PORT=$PORT setsid nohup node "$SERVER" >"$TMP/s1.log" 2>&1 < /dev/null & SRV=$!
wait_port "$PORT" || { fail "Start"; cat "$TMP/s1.log"; kill $SRV 2>/dev/null; exit 1; }

H=$(curl -s "http://127.0.0.1:$PORT/api/v1/health")
echo "$H" | grep -q '"setup":true' && pass "Setup-Modus aktiv" || fail "Setup-Modus"

# Setup (Demo) → Token
R=$(curl -s -X POST "http://127.0.0.1:$PORT/api/v1/setup" -H 'Content-Type: application/json' -d "{\"dataSource\":\"demo\",\"port\":$PORT}")
TOKEN=$(echo "$R" | jget token)
[ -n "$TOKEN" ] && pass "Setup-Token erhalten (Demo)" || fail "kein Token"
kill $SRV 2>/dev/null; node -e "setTimeout(function(){},500)" 2>/dev/null

# Neustart (aktiver Modus)
SYNTH_PAYPAL_SYNC_PORT=$PORT setsid nohup node "$SERVER" >"$TMP/s2.log" 2>&1 < /dev/null & SRV=$!
wait_port "$PORT" || { fail "Neustart"; cat "$TMP/s2.log"; kill $SRV 2>/dev/null; exit 1; }

H2=$(curl -s "http://127.0.0.1:$PORT/api/v1/health")
echo "$H2" | grep -q '"setup":false' && pass "Normalbetrieb aktiv" || fail "Normalbetrieb"

# config-info → Demo-Modus, keine Keys
INFO=$(curl -s "http://127.0.0.1:$PORT/api/v1/config-info")
[ "$(echo "$INFO" | jget info.dataSource)" = "demo" ] && pass "config-info: Demo" || fail "config-info"
[ "$(echo "$INFO" | jget info.hasPaypalKeys)" = "false" ] && pass "keine PayPal-Keys gespeichert (Demo)" || fail "unerwartete Keys"

# Plan OHNE Token → 401
C=$(curl -s -o /dev/null -w '%{http_code}' -X POST "http://127.0.0.1:$PORT/api/v1/plan")
[ "$C" = "401" ] && pass "Plan ohne Token → 401" || fail "Token-Gate ($C)"

# Plan MIT Token → Dry-Run
P=$(curl -s -X POST "http://127.0.0.1:$PORT/api/v1/plan" -H "X-Synth-Token: $TOKEN")
TOPUSH=$(echo "$P" | jget plan.summary.toPush)
SKIP=$(echo "$P" | jget plan.summary.skipped)
DRY=$(echo "$P" | jget dryRun)
[ "$DRY" = "true" ] && pass "Plan ist Dry-Run" || fail "Dry-Run-Flag fehlt"
[ "${TOPUSH:-0}" -gt 0 ] 2>/dev/null && pass "Plan: toPush=$TOPUSH (>0)" || fail "toPush nicht >0"
[ "${SKIP:-0}" -gt 0 ] 2>/dev/null && pass "Plan: skipped=$SKIP (Gründe erkannt)" || fail "keine übersprungenen"

# Push OHNE confirm → 400
C2=$(curl -s -o /dev/null -w '%{http_code}' -X POST "http://127.0.0.1:$PORT/api/v1/push" -H "X-Synth-Token: $TOKEN" -H 'Content-Type: application/json' -d '{}')
[ "$C2" = "400" ] && pass "Push ohne confirm → 400" || fail "confirm-Gate ($C2)"

# Push MIT confirm (Demo = simuliert)
PU=$(curl -s -X POST "http://127.0.0.1:$PORT/api/v1/push" -H "X-Synth-Token: $TOKEN" -H 'Content-Type: application/json' -d '{"confirm":true}')
PUSHED=$(echo "$PU" | jget pushed)
SRC=$(echo "$PU" | jget source)
[ "${PUSHED:-0}" -gt 0 ] 2>/dev/null && [ "$SRC" = "demo" ] && pass "Demo-Push simuliert: pushed=$PUSHED (kein Netzwerk)" || fail "Push fehlgeschlagen (pushed=$PUSHED src=$SRC)"

# Gegencheck: im Demo-Log keine echten API-Hosts
grep -qiE "api-m\.paypal\.com|myshopify\.com" "$TMP/s2.log" && fail "unerwarteter Netzwerk-Host im Log" || pass "kein Netzwerkzugriff im Demo-Modus"

kill $SRV 2>/dev/null; rm -rf "$TMP"
echo "========================"
[ "$FAIL" = 0 ] && { echo "ALLE TESTS BESTANDEN"; exit 0; } || { echo "FEHLGESCHLAGEN"; exit 1; }
