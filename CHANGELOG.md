# Changelog — SYNTH.PAYPAL SYNC

## [0.2.1] — 2026-12-19

### Fixed
- **Finishing the setup wizard now takes effect immediately.** The shared server core read the config only once at start, so after the wizard the app stayed in setup mode (all routes answered "Setup required") until a manual restart. Config is now re-read per request (a port change still needs a restart). New regression test `tests/setup-live.sh`, run in CI.
- README status now states what was actually tested.

## [0.2.0] — 2026-12-11 — BETA
The pure demo reconciliation becomes a **tracking sync Shopify → PayPal** with a setup wizard.

### New
- **Setup wizard** (web/setup.html): Mode (Demo/Live) → PayPal → Shopify → Options,
  with "Test connection" (new setup hook `onSetupTest`, origin-checked, stores nothing).
- **Two data sources:** Demo (synthetic, no network) and Live (your own keys, local only in config.json 0600).
- **PayPal/Shopify clients** (`src/paypal.js`, `src/shopify.js`, `src/httpc.js`) — dependency-free:
  OAuth, transaction search, Shopify order fetch with tracking, `trackers-batch` (Add Tracking).
- **Plan/push separation** (`src/tracksync.js`): dry-run plan (toPush/skipped with reasons), push only with `confirm:true`, individual selection.
- New endpoints: `POST /api/v1/plan`, `POST /api/v1/push`, `POST /api/v1/test-connection`, `GET /api/v1/config-info`.
- Docs `docs/API-KEYS.md` (obtaining a PayPal REST app + Shopify custom app). Port set to 4918; Apache-2.0.

### Security
- Secrets local only (config.json, `.gitignore`); push requires confirmation; demo mode makes no network access (verified by the smoke test).

## [0.1.0] — 2026-12-09 — BETA (test open)
First blueprint build on `synth-kit.js`. Derived as a **clean reference reimplementation** from a
live PayPal/Shopify reconciliation — only the API/matching *structure* was studied,
**no** real data/keys were carried over.

### New
- Pure matching logic `src/reconcile.js` (reference normalization + amount tolerance 0.02 EUR).
- Bundled synthetic demo data (7 PayPal txns, 6 Shopify orders) with hits,
  open items and one amount discrepancy.
- Endpoints: `GET /api/v1/orders`, `POST /api/v1/sync` (token, dry run), `GET /api/v1/report`.
- Dashboard (demo lists, "Start reconciliation", report with matched/unmatched/discrepancy), setup wizard, CLI, installer.
- Smoke test (token gate, matched>0 + open item, report endpoint), tool-free/no network.

### Open
Real PayPal/Shopify export formats (CSV/API), multi-currency/partial payments/fees, device test, screenshots, license/visibility.
