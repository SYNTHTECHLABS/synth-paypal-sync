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
body=$(node -e "const c=JSON.parse(process.argv[1]);console.log(JSON.stringify({target:'both',paypalEnv:'sandbox',paypalClientId:c.paypalClientId,paypalSecret:c.paypalSecret,shopDomain:c.shopDomain,shopifyToken:c.shopifyToken}))" "$C")
r=$(curl -s -X POST $U/api/v1/setup-test -H 'Content-Type: application/json' -H "Origin: $U" -d "$body")
echo "$r" | grep -q '"paypal":{"ok":true' && ok "PayPal connection test green" || bad "PayPal connection test: $r"
echo "$r" | grep -q '"shopify":{"ok":true' && ok "Shopify connection test green" || bad "Shopify connection test: $r"
bad_r=$(curl -s -X POST $U/api/v1/setup-test -H 'Content-Type: application/json' -H "Origin: $U" -d "$(echo "$body" | sed 's/shpat_demo/shpat_wrong/;s/EDEMO/EWRONG/')")
echo "$bad_r" | grep -q '"paypal":{"ok":false' && echo "$bad_r" | grep -q '"shopify":{"ok":false' && ok "wrong credentials rejected" || bad "wrong credentials: $bad_r"
full=$(node -e "const c=JSON.parse(process.argv[1]);console.log(JSON.stringify({port:Number(process.argv[2]),dataSource:'live',paypalEnv:'sandbox',paypalClientId:c.paypalClientId,paypalSecret:c.paypalSecret,shopDomain:c.shopDomain,shopifyToken:c.shopifyToken}))" "$C" "$AP")
TOK=$(curl -s -X POST $U/api/v1/setup -H 'Content-Type: application/json' -H "Origin: $U" -d "$full" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).token||''))")
[ -n "$TOK" ] && ok "setup stored live config, token issued" || bad "setup"
plan=$(curl -s -X POST $U/api/v1/plan -H "x-synth-token: $TOK" -H "Origin: $U")
echo "$plan" | grep -q '"source":"live"' && echo "$plan" | grep -q '"toPush":4,"skipped":2' && ok "live plan: 4 to push, 2 skipped (live mode cannot see PayPal-side tracking)" || bad "plan: $(echo "$plan" | head -c 300)"
push=$(curl -s -X POST $U/api/v1/push -H "x-synth-token: $TOK" -H "Origin: $U" -H 'Content-Type: application/json' -d '{"confirm":true}')
echo "$push" | grep -q '"pushed":4' && grep -q "received 4 tracker" "$t/mock.log" && ok "confirmed push reached the mock (4 trackers)" || bad "push: $(echo "$push" | head -c 300)"
[ $fail = 0 ] && echo "ALL TESTS PASSED" || { echo "SOME TESTS FAILED"; tail -5 "$t/app.log"; exit 1; }
