# BLUEPRINT — SYNTH.PAYPAL SYNC

## In brief
Tracking sync **Shopify → PayPal**. For each shipped Shopify order it finds the PayPal payment, lets PayPal confirm it,
and adds the tracking number and carrier ("Add Tracking"). Dry-run preview first, confirmed write second, read-back after.
Dependency-free, binds 127.0.0.1. Demo mode runs without any network.

## Problem/benefit
PayPal protects sellers better (and decides disputes faster) when a payment carries a tracking number. Doing this by hand
for every order is slow and error-prone. This tool automates it but never guesses: nothing is written unless PayPal itself
confirms the payment, and you confirm the preview.

## Architecture
```
Browser (+Token) → src/server.js (src/synth-kit.js)
   Shopify (GraphQL, read-only)  src/shopify.js     orders, payments, fulfillments  (Dev Dashboard app or legacy token)
   src/evidence.js               payment kind, PayPal reference from the receipt, shipments (pure)
   src/carriers.js               Shopify carrier text → PayPal code; auto / fixed / per shipment (pure)
   PayPal REST                   src/paypal.js      verify payment, "already tracked?", add tracking, read back
   src/tracksync.js              builds the preview (the "plan") from the above (dry run)
   src/autosync.js               optional automatic run: settings and rules (off / preview / transfer), run log
   demo/*.json + src/demo-paypal.js   synthetic orders and an in-process PayPal stand-in (demo mode, no network)
```
Per order: tracking number? → paid with PayPal? → PayPal reference in the receipt? → PayPal confirms (amount, currency, status)?
→ tracker not yet at PayPal? → carrier. Everything else is skipped **with a reason**.

## Workflow
Setup wizard (mode, PayPal, Shopify, carrier) → "Create preview (dry run)" → review, optionally change a carrier per shipment →
tick the confirmation → "Transfer". Writes go one at a time, each read back from PayPal; the first problem stops the run.
A second run transfers nothing twice.
Optional **auto-sync** (off by default): a timer in the app runs the same steps every N minutes, either preview only or with automatic transfer (explicit acknowledgement, same safeguards, pauses itself after the first problem, one run at a time).

## Security
See SECURITY.md. Secrets stay in a local 0600 config; loopback only; token + origin check on every non-GET; the write needs
`confirm:true`; no customer data is requested from Shopify; the preview is rebuilt at transfer time and never trusts a stale one.

## Tested
`tests/smoke.sh` (demo flow, gates, no network), `tests/setup-live.sh` (setup takes effect without restart),
`tests/mock-flow.sh` (live flow against a local HTTPS mock: client-credentials and legacy Shopify login, wrong credentials,
plan, carriers, already-tracked, confirmation gate, per-shipment carrier choice, read-back, second run),
`tests/auto-flow.sh` (auto-sync against the mock: off by default, token and acknowledgement gates, preview-only writes nothing, the timer fires, a failed write pauses the automation, resume, no duplicates), `tests/unit.cjs`.
Open: a run against the real PayPal/Shopify services by a third party; payments split over several PayPal captures.

## License
Apache-2.0.
