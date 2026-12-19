# Changelog — SYNTH.PAYPAL SYNC

## [0.4.0] — 2026-12-19

### New — optional Auto-sync
- Dashboard card **Auto-sync**: **Off** (default) · **Preview only** (checks regularly, writes nothing) · **Transfer automatically** (needs an explicit acknowledgement). Interval 5 minutes to 24 hours.
- The automatic transfer uses the same safeguards as the manual one (PayPal confirms the payment, already-tracked is skipped, one write at a time, read-back). Carrier "Other" without a name is held back. **After any failed or unconfirmed write it pauses itself** until you press Resume.
- Run log on the dashboard, "Run now", the stored preview is shown again after a reload (`GET /api/v1/last-plan`), manual and automatic runs never overlap.
- New API: `GET/POST /api/v1/autosync`, `POST /api/v1/autosync/run`.
- Tests: `tests/auto-flow.sh` (new, in CI) and unit tests for the settings rules.

## [0.3.0] — 2026-12-19

### Changed — works like the production flow
- **Matching rebuilt.** The plan no longer searches PayPal for a matching invoice number. It reads the payment receipt of each Shopify order, takes the PayPal reference from it and lets **PayPal confirm** the payment (amount, currency, status) before anything is written. Orders without a usable reference are skipped and listed, never guessed.
- **Already-tracked is now detected in live mode** (PayPal is asked before writing), and every write is read back. A second run transfers nothing twice.
- Shopify orders are fetched with **GraphQL** (no customer data requested). PayPal Transaction Search is no longer needed.

### New
- **Shopify Dev Dashboard apps:** Client ID + Client secret (client-credentials login with automatic token renewal). The old `shpat_…` token still works. Setup wizard, connection test (shows missing `read_orders`) and docs updated.
- **Carriers from Shopify:** the carrier of each shipment is taken from the Shopify fulfillment and translated to PayPal's carrier code; carriers without a code are sent as "Other" with their name. Wizard/dashboard setting "automatic" or "always the same carrier" with a default, and a per-shipment choice in the plan.
- Look-back is now in days of **Shopify orders** (default 60, max 365).

### Removed
- PayPal transaction search and the invoice-number matching (`src/reconcile.js`).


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
