#!/data/data/com.termux/files/usr/bin/bash
# SYNTH.PAYPAL SYNC — smoke/MVP test (tool-free, NO network; demo mode).
# Proves: setup(demo); token gate (401); dry-run plan (toPush>0, skipped reasons);
# confirm gate (400 without confirm); push in demo mode = simulated (pushed>0), no network.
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

# Start (setup mode)
SYNTH_PAYPAL_SYNC_PORT=$PORT setsid nohup node "$SERVER" >"$TMP/s1.log" 2>&1 < /dev/null & SRV=$!
wait_port "$PORT" || { fail "Start"; cat "$TMP/s1.log"; kill $SRV 2>/dev/null; exit 1; }

H=$(curl -s "http://127.0.0.1:$PORT/api/v1/health")
echo "$H" | grep -q '"setup":true' && pass "setup mode active" || fail "setup mode"

# Setup (demo) → token
R=$(curl -s -X POST "http://127.0.0.1:$PORT/api/v1/setup" -H 'Content-Type: application/json' -d "{\"dataSource\":\"demo\",\"port\":$PORT}")
TOKEN=$(echo "$R" | jget token)
[ -n "$TOKEN" ] && pass "setup token received (demo)" || fail "no token"
kill $SRV 2>/dev/null; node -e "setTimeout(function(){},500)" 2>/dev/null

# Restart (active mode)
SYNTH_PAYPAL_SYNC_PORT=$PORT setsid nohup node "$SERVER" >"$TMP/s2.log" 2>&1 < /dev/null & SRV=$!
wait_port "$PORT" || { fail "Restart"; cat "$TMP/s2.log"; kill $SRV 2>/dev/null; exit 1; }

H2=$(curl -s "http://127.0.0.1:$PORT/api/v1/health")
echo "$H2" | grep -q '"setup":false' && pass "normal operation active" || fail "normal operation"

# config-info → demo mode, no keys
INFO=$(curl -s "http://127.0.0.1:$PORT/api/v1/config-info")
[ "$(echo "$INFO" | jget info.dataSource)" = "demo" ] && pass "config-info: demo" || fail "config-info"
[ "$(echo "$INFO" | jget info.hasPaypalKeys)" = "false" ] && pass "no PayPal keys stored (demo)" || fail "unexpected keys"

# Plan WITHOUT token → 401
C=$(curl -s -o /dev/null -w '%{http_code}' -X POST "http://127.0.0.1:$PORT/api/v1/plan")
[ "$C" = "401" ] && pass "plan without token → 401" || fail "token gate ($C)"

# Plan WITH token → dry run
P=$(curl -s -X POST "http://127.0.0.1:$PORT/api/v1/plan" -H "X-Synth-Token: $TOKEN")
TOPUSH=$(echo "$P" | jget plan.summary.toPush)
SKIP=$(echo "$P" | jget plan.summary.skipped)
DRY=$(echo "$P" | jget dryRun)
[ "$DRY" = "true" ] && pass "plan is a dry run" || fail "dry-run flag missing"
[ "${TOPUSH:-0}" -gt 0 ] 2>/dev/null && pass "plan: toPush=$TOPUSH (>0)" || fail "toPush not >0"
[ "${SKIP:-0}" -gt 0 ] 2>/dev/null && pass "plan: skipped=$SKIP (reasons detected)" || fail "no skipped items"

# Push WITHOUT confirm → 400
C2=$(curl -s -o /dev/null -w '%{http_code}' -X POST "http://127.0.0.1:$PORT/api/v1/push" -H "X-Synth-Token: $TOKEN" -H 'Content-Type: application/json' -d '{}')
[ "$C2" = "400" ] && pass "push without confirm → 400" || fail "confirm gate ($C2)"

# Push WITH confirm (demo = simulated)
PU=$(curl -s -X POST "http://127.0.0.1:$PORT/api/v1/push" -H "X-Synth-Token: $TOKEN" -H 'Content-Type: application/json' -d '{"confirm":true}')
PUSHED=$(echo "$PU" | jget pushed)
SRC=$(echo "$PU" | jget source)
[ "${PUSHED:-0}" -gt 0 ] 2>/dev/null && [ "$SRC" = "demo" ] && pass "demo push simulated: pushed=$PUSHED (no network)" || fail "push failed (pushed=$PUSHED src=$SRC)"

# Cross-check: no real API hosts in the demo log
grep -qiE "api-m\.paypal\.com|myshopify\.com" "$TMP/s2.log" && fail "unexpected network host in log" || pass "no network access in demo mode"

kill $SRV 2>/dev/null; rm -rf "$TMP"
echo "========================"
[ "$FAIL" = 0 ] && { echo "ALL TESTS PASSED"; exit 0; } || { echo "FAILED"; exit 1; }
