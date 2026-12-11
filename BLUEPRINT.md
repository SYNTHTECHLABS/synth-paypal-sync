# BLUEPRINT — SYNTH.PAYPAL SYNC

## In brief
Local reference reconciliation between PayPal and Shopify: matches payments to orders
(via order reference + amount) and shows hits, open items and amount discrepancies.
**Dry run over synthetic demo data** — dependency-free, binds 127.0.0.1.

## Problem/benefit
In day-to-day shop operations, PayPal receipts and Shopify orders don't always line up cleanly
(missing reference, partial payment, wrong amount). This blueprint shows the matching logic
as a safe reference: you immediately see which payments are matched, which stay open
and where amounts diverge — without ever touching a live service.

## Architecture
```
Browser (+Token) → src/server.js (src/synth-kit.js)
   demo/paypal-transactions.json  ┐
   demo/shopify-orders.json       ┴→ src/reconcile.js (pure, no I/O)
   Report → in-memory + ~/.local/share/synth/paypal-sync/report.json (0600)
```
Reconciliation (`reconcile`):
1. Index Shopify by normalized reference (`#BF1234` pattern, alphanumeric fallback).
2. Per PayPal txn: look up reference → compare amount (tolerance 0.02 EUR, same currency).
3. Hit → `matched`; reference matches, amount doesn't → `discrepancies`; no reference / no
   order → `unmatchedPaypal`; unconsumed orders → `unmatchedShopify`.

Zero-dep (Node standard modules only). No external processes, no network.

## Workflow (MVP)
Setup (port only) → dashboard shows demo txns/orders → **"Start reconciliation"** (token) →
report with matched/discrepancies/open-PayPal/open-Shopify. `GET /api/v1/report` fetches it again.

## Security
See SECURITY.md. Core rules: no API keys (neither stored nor in the repo); synthetic
demo data only; token+origin for `POST /api/v1/sync`; loopback binding; live sync deliberately out of scope.

## Tested
`tests/smoke.sh`: health, setup token, demo data loaded, 401 without token, dry-run reconciliation
(`matched>0` **and** at least one open item), `GET /api/v1/report`. Tool-free, no network.
Open: real PayPal/Shopify export formats (CSV/API), large data volumes, multi-currency, partial payments,
device test/screenshots.

## License
`pending`. Own code dependency-free (Node standard modules only).
