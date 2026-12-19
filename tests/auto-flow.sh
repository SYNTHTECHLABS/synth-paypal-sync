#!/usr/bin/env bash
# Auto-sync against the local mock (no real PayPal/Shopify): preview-only writes nothing, transfer needs the acknowledgement,
# a failed write PAUSES the automation, resume finishes the rest, a further run writes nothing twice, the timer really fires.
set -u
cd "$(dirname "$0")/.."
fail=0; ok(){ echo "ok    $1"; }; bad(){ echo "FAIL  $1"; fail=1; }
t=$(mktemp -d "${TMPDIR:-/tmp}/ppauto.XXXXXX"); pids=""
trap 'kill $pids 2>/dev/null; rm -rf "$t"' EXIT
free(){ node -e "const n=require('net');const s=n.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>console.log(p))})"; }
MP=$(free); AP=$(free)
SYNTH_MOCK_FAIL=DEMO-DPD-1002 node tests/mock-apis.cjs "$MP" "$t/certs" >"$t/mock.log" 2>&1 & pids="$!"
for _ in $(seq 1 40); do [ -s "$t/certs/cert.pem" ] && grep -q "mock PayPal" "$t/mock.log" && break; sleep .2; done
export SYNTH_PAYPAL_SYNC_PAYPAL_BASE_URL="https://127.0.0.1:$MP" SYNTH_PAYPAL_SYNC_SHOPIFY_BASE_URL="https://127.0.0.1:$MP" NODE_EXTRA_CA_CERTS="$t/certs/cert.pem"
export SYNTH_PAYPAL_SYNC_CONFIG_DIR="$t/config" SYNTH_PAYPAL_SYNC_DATA_DIR="$t/data" SYNTH_PAYPAL_SYNC_PORT="$AP" SYNTH_PAYPAL_SYNC_AUTO_FAST=1
node src/server.js >"$t/app.log" 2>&1 & pids="$pids $!"
U=http://127.0.0.1:$AP
for _ in $(seq 1 40); do curl -fs -m1 $U/api/v1/health >/dev/null && break; sleep .2; done
C=$(node -e "console.log(JSON.stringify(require('./tests/mock-apis.cjs').CREDS))")
j(){ node -e "const c=JSON.parse(process.argv[1]);console.log(c[process.argv[2]])" "$C" "$1"; }
post(){ curl -s -X POST "$U$1" -H 'Content-Type: application/json' -H "Origin: $U" "${@:3}" -d "$2"; }
field(){ node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{let v=JSON.parse(s);for(const k of process.argv[1].split('.'))v=v&&v[k];console.log(v==null?'':v)}catch(e){console.log('')}})" "$1"; }
writes(){ grep -c "mock PayPal: write.*-> 200" "$t/mock.log"; }

body='{"port":'$AP',"dataSource":"live","paypalEnv":"sandbox","paypalClientId":"'$(j paypalClientId)'","paypalSecret":"'$(j paypalSecret)'","shopDomain":"'$(j shopDomain)'","shopifyAuth":"client_credentials","shopifyClientId":"'$(j shopifyClientId)'","shopifyClientSecret":"'$(j shopifyClientSecret)'"}'
TOK=$(post /api/v1/setup "$body" | field token)
[ -n "$TOK" ] && ok "live setup against the mock" || bad "setup"
H="x-synth-token: $TOK"

# default: off; nothing runs
s=$(curl -s $U/api/v1/autosync)
[ "$(echo "$s" | field settings.mode)" = off ] && ok "auto-sync is off by default" || bad "default: $s"
r=$(post /api/v1/autosync/run '{}' -H "$H"); echo "$r" | grep -q 'off' && ok "run now refused while off" || bad "run while off: $r"
c=$(curl -s -o /dev/null -w '%{http_code}' -X POST $U/api/v1/autosync -H 'Content-Type: application/json' -d '{"mode":"preview"}')
[ "$c" = 401 ] && ok "changing auto-sync needs the token" || bad "token gate ($c)"

# transfer needs the acknowledgement; bad values rejected
c=$(curl -s -o /dev/null -w '%{http_code}' -X POST $U/api/v1/autosync -H "$H" -H "Origin: $U" -H 'Content-Type: application/json' -d '{"mode":"transfer"}')
[ "$c" = 400 ] && ok "automatic transfer without acknowledgement -> 400" || bad "ack gate ($c)"
c=$(curl -s -o /dev/null -w '%{http_code}' -X POST $U/api/v1/autosync -H "$H" -H "Origin: $U" -H 'Content-Type: application/json' -d '{"mode":"preview","intervalMinutes":1}')
[ "$c" = 400 ] && ok "interval below 5 minutes -> 400" || bad "interval gate ($c)"

# preview only: runs, shows the plan, writes NOTHING
post /api/v1/autosync '{"mode":"preview","intervalMinutes":5}' -H "$H" >/dev/null
# the timer fires by itself (fast mode)
for _ in $(seq 1 30); do n=$(curl -s $U/api/v1/autosync | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).log.filter(x=>x.trigger==='timer').length))"); [ "${n:-0}" -ge 1 ] && break; sleep .3; done
[ "${n:-0}" -ge 1 ] && ok "the timer runs on its own (log shows trigger=timer)" || bad "timer did not fire"

r=$(post /api/v1/autosync/run '{}' -H "$H")
[ "$(echo "$r" | field entry.toPush)" = 3 ] && [ -z "$(echo "$r" | field entry.pushed)" ] && [ "$(writes)" = 0 ] && ok "preview mode: 3 ready, nothing written" || bad "preview run: $(echo "$r" | head -c 300)"


# automatic transfer: first write fine, second fails once -> pause
post /api/v1/autosync '{"mode":"transfer","intervalMinutes":5,"acknowledge":true}' -H "$H" >/dev/null
r=$(post /api/v1/autosync/run '{}' -H "$H")
[ "$(echo "$r" | field entry.pushed)" = 1 ] && [ "$(echo "$r" | field entry.failed)" = 1 ] && ok "transfer mode: 1 written, the failing one stops the run" || bad "transfer run: $(echo "$r" | head -c 400)"
[ "$(writes)" = 1 ] && ok "only one write reached the mock (stopped at the first problem)" || bad "writes: $(writes)"
s=$(curl -s $U/api/v1/autosync)
echo "$s" | field settings.pausedReason | grep -q . && ok "automation paused itself" || bad "not paused: $s"
c=$(curl -s -o /dev/null -w '%{http_code}' -X POST $U/api/v1/autosync/run -H "$H" -H "Origin: $U" -H 'Content-Type: application/json' -d '{}')
[ "$c" = 409 ] && ok "run refused while paused" || bad "paused run ($c)"
sleep 2; [ "$(writes)" = 1 ] && ok "timer stays quiet while paused" || bad "writes while paused: $(writes)"
lp=$(curl -s $U/api/v1/last-plan); [ "$(echo "$lp" | field plan.summary.toPush)" = 2 ] && ok "stored preview shows what is left (2)" || bad "last-plan: $(echo "$lp" | head -c 200)"

# resume -> the rest goes through, then nothing twice
r=$(post /api/v1/autosync '{"resume":true}' -H "$H"); [ -z "$(echo "$r" | field settings.pausedReason)" ] && ok "resume clears the pause" || bad "resume: $r"
r=$(post /api/v1/autosync/run '{}' -H "$H")
[ "$(echo "$r" | field entry.pushed)" = 2 ] && [ "$(writes)" = 3 ] && ok "after resume: remaining 2 written (3 in total)" || bad "resume run: $(echo "$r" | head -c 300) writes=$(writes)"
r=$(post /api/v1/autosync/run '{}' -H "$H")
[ "$(echo "$r" | field entry.toPush)" = 0 ] && [ "$(writes)" = 3 ] && ok "next run: nothing left, no duplicate writes" || bad "third run: $(echo "$r" | head -c 300)"

# switching back to off stops everything
post /api/v1/autosync '{"mode":"off"}' -H "$H" >/dev/null
[ "$(curl -s $U/api/v1/autosync | field nextRunAt)" = "" ] && ok "off: nothing scheduled" || bad "still scheduled"
[ $fail = 0 ] && echo "ALL TESTS PASSED" || { echo "SOME TESTS FAILED"; tail -5 "$t/app.log"; tail -5 "$t/mock.log"; exit 1; }
