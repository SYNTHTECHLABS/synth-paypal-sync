#!/usr/bin/env bash
# Live-mode flow against the local mock (no real PayPal/Shopify): setup test, plan, confirmed push, rejected bad credentials.
set -u
cd "$(dirname "$0")/.."
fail=0; ok(){ echo "ok    $1"; }; bad(){ echo "FAIL  $1"; fail=1; }
t=$(mktemp -d "${TMPDIR:-/tmp}/ppmock.XXXXXX"); pids=""
trap 'kill $pids 2>/dev/null; rm -rf "$t"' EXIT
free(){ node -e "const n=require('net');const s=n.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>console.log(p))})"; }
MP=$(free); AP=$(free)
node tests/mock-apis.cjs "$MP" "$t/certs" >"$t/mock.log" 2>&1 & pids="$!"
for _ in $(seq 1 40); do [ -s "$t/certs/cert.pem" ] && grep -q "mock PayPal" "$t/mock.log" && break; sleep .2; done
export SYNTH_PAYPAL_SYNC_PAYPAL_BASE_URL="https://127.0.0.1:$MP" SYNTH_PAYPAL_SYNC_SHOPIFY_BASE_URL="https://127.0.0.1:$MP" NODE_EXTRA_CA_CERTS="$t/certs/cert.pem"
export SYNTH_PAYPAL_SYNC_CONFIG_DIR="$t/config" SYNTH_PAYPAL_SYNC_DATA_DIR="$t/data" SYNTH_PAYPAL_SYNC_PORT="$AP"
node src/server.js >"$t/app.log" 2>&1 & pids="$pids $!"
U=http://127.0.0.1:$AP
for _ in $(seq 1 40); do curl -fs -m1 $U/api/v1/health >/dev/null && break; sleep .2; done
C=$(node -e "const m=require('./tests/mock-apis.cjs').CREDS;console.log(JSON.stringify(m))")
j(){ node -e "const c=JSON.parse(process.argv[1]);console.log(c[process.argv[2]])" "$C" "$1"; }
mk(){ node -e "const c=JSON.parse(process.argv[1]);const o=Object.assign({paypalEnv:'sandbox',paypalClientId:c.paypalClientId,paypalSecret:c.paypalSecret,shopDomain:c.shopDomain},JSON.parse(process.argv[2]));console.log(JSON.stringify(o))" "$C" "$1"; }
post(){ curl -s -X POST "$U$1" -H 'Content-Type: application/json' -H "Origin: $U" "${@:3}" -d "$2"; }

# 1. connection tests: new Shopify app (client credentials), legacy token, wrong credentials
r=$(post /api/v1/setup-test "$(mk '{"target":"both","shopifyAuth":"client_credentials","shopifyClientId":"'$(j shopifyClientId)'","shopifyClientSecret":"'$(j shopifyClientSecret)'"}')")
echo "$r" | grep -q '"paypal":{"ok":true' && ok "PayPal connection test green" || bad "PayPal connection test: $r"
echo "$r" | grep -q '"shopify":{"ok":true' && ok "Shopify (Dev Dashboard app, client credentials) connection test green" || bad "Shopify client credentials: $r"
r=$(post /api/v1/setup-test "$(mk '{"target":"shopify","shopifyAuth":"legacy","shopifyToken":"'$(j shopifyToken)'"}')")
echo "$r" | grep -q '"shopify":{"ok":true' && ok "Shopify (legacy token) connection test green" || bad "Shopify legacy token: $r"
r=$(post /api/v1/setup-test "$(mk '{"target":"both","paypalSecret":"EWRONG","shopifyAuth":"client_credentials","shopifyClientId":"'$(j shopifyClientId)'","shopifyClientSecret":"shpss_wrong"}')")
echo "$r" | grep -q '"paypal":{"ok":false' && echo "$r" | grep -q '"shopify":{"ok":false' && ok "wrong credentials rejected (PayPal and Shopify)" || bad "wrong credentials: $r"

# 2. setup (live, auto carrier) and plan
TOK=$(post /api/v1/setup "$(mk '{"port":'$AP',"dataSource":"live","carrierMode":"auto","shopifyAuth":"client_credentials","shopifyClientId":"'$(j shopifyClientId)'","shopifyClientSecret":"'$(j shopifyClientSecret)'"}')" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).token||''))")
[ -n "$TOK" ] && ok "setup stored live config, token issued" || bad "setup"
plan=$(post /api/v1/plan '{}' -H "x-synth-token: $TOK")
echo "$plan" | grep -q '"source":"live"' && echo "$plan" | grep -q '"toPush":3,"skipped":5' && ok "live plan: 3 to push, 5 skipped" || bad "plan: $(echo "$plan" | head -c 400)"
echo "$plan" | grep -q '"already-tracked":1' && ok "tracker that already exists at PayPal is detected" || bad "already-tracked missing"
echo "$plan" | grep -q '"carrier":"DPD_DE"' && echo "$plan" | grep -q '"carrierName":"Hermes"' && ok "carriers come from Shopify (DPD Germany -> DPD_DE, Hermes -> OTHER + name)" || bad "carriers"

# 3. confirmation gate, push with one carrier override, read back
c=$(curl -s -o /dev/null -w '%{http_code}' -X POST $U/api/v1/push -H "x-synth-token: $TOK" -H "Origin: $U" -H 'Content-Type: application/json' -d '{}')
[ "$c" = 400 ] && ok "push without confirm -> 400" || bad "confirm gate ($c)"
push=$(post /api/v1/push '{"confirm":true,"carriers":{"5000001:DEMO-DHL-1001":"GLS"}}' -H "x-synth-token: $TOK")
echo "$push" | grep -q '"pushed":3' && echo "$push" | grep -q 'CONFIRMED' && grep -c "mock PayPal: write" "$t/mock.log" | grep -q '^3$' && ok "confirmed push: 3 writes reached the mock, each read back from PayPal" || bad "push: $(echo "$push" | head -c 400)"
echo "$push" | grep -q '"carrier":"GLS"' && ok "per-shipment carrier choice honoured" || bad "carrier override"

# 4. second run must not write again
plan2=$(post /api/v1/plan '{}' -H "x-synth-token: $TOK")
echo "$plan2" | grep -q '"toPush":0' && ok "second plan: nothing left to transfer (no duplicates)" || bad "second plan: $(echo "$plan2" | head -c 300)"
[ $fail = 0 ] && echo "ALL TESTS PASSED" || { echo "SOME TESTS FAILED"; tail -5 "$t/app.log"; exit 1; }
