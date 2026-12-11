# Security — SYNTH.PAYPAL SYNC

**Risk classification: sensitive** (conceptually touches payment/order data).

## Core commitments
- **No API keys stored, none in the repo.** Setup only asks for a port; there is no
  field for PayPal/Shopify credentials. A live reconciliation would have to receive keys at runtime
  (not persisted) — but that is **not part of this blueprint**.
- **Synthetic demo data only.** All names/emails/amounts/IDs are made up
  (`Jane Doe`, `demo-kunde1@example.com`, `SHOP-5001`, `PPDEMO…`). No real
  customer data is read, bundled or emitted.
- **Live sync is confirm-gated & out of scope.** Writing to PayPal/Shopify is a live action and
  is not performed by this blueprint. The only "sync" is a pure dry-run computation
  over demo data (no external calls).

## Measures
| Risk | Measure |
|---|---|
| Unauthorized action | `POST /api/v1/sync` requires a token (`X-Synth-Token`, timing-safe) **and** an origin check (loopback:port only). |
| Data exfiltration | No network code, no external processes. The report contains only fields derived from demo data. |
| Secrets in the repo | `.gitignore` covers `config.json`, `*.token`, `*.log`, `runtime.json`, `.env*`. Token only under `~/.config/synth/paypal-sync/` (0600). |
| Code injection | No shell, no free command field; pure JSON processing with a body limit (from the kit). |
| Demo/live confusion | Dashboard + setup clearly mark "dry run / demo data"; `status()` reports `mode:"dry-run"`. |

## Limitations
- No TLS (loopback binding; device = trust boundary). Token in the browser `localStorage`.
- The matching heuristic (reference `#BF…` + amount tolerance 0.02 EUR) is deliberately simple and
  not yet hardened for real exports (multi-currency, partial payments, fees/refunds excluded).

## Before release
Secret scan (no real emails/names); check demo data; device test + screenshots; license/visibility.
