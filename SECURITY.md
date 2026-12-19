# Security — SYNTH.PAYPAL SYNC

**Risk classification: sensitive** (it reads order and payment data and writes tracking to PayPal).

## What the tool does with your accounts
- **Demo mode** uses only synthetic data and makes **no network access at all** (checked by `tests/smoke.sh`).
- **Live mode** stores your PayPal client ID/secret and your Shopify credentials (Dev Dashboard Client ID + secret, or a legacy
  Admin API token) **locally** in `~/.config/synth/paypal-sync/config.json`, permissions `0600`. They are never sent anywhere except
  to `api-m.paypal.com` / `api-m.sandbox.paypal.com` and your own `<shop>.myshopify.com`. They are never part of the repository (`.gitignore`).
- **Shopify access is read-only** (`read_orders`). The GraphQL query asks for no customer data (no names, addresses, e-mails).
- **The only write** is "Add Tracking" at PayPal. It happens only after `confirm:true`, one shipment at a time, and each write is read back. The optional **auto-sync** is off by default; its automatic transfer mode needs an explicit acknowledgement, applies the same checks, and pauses itself after any failed or unconfirmed write.

## Measures
| Risk | Measure |
|---|---|
| Unauthorized action | Every non-GET request needs the access token (`X-Synth-Token`, timing-safe compare) **and** an origin check (loopback + own port only). |
| Wrong write | The preview is rebuilt from fresh data at transfer time. PayPal must confirm amount, currency and status of the referenced payment first. Nothing is guessed: orders without a usable PayPal reference are skipped. |
| Unattended writes | Auto-sync is off by default. "Preview only" never writes. "Transfer automatically" needs `acknowledge:true` (withdrawn when you leave that mode), uses the same checks as the manual transfer, holds back anything unclear (carrier "Other" without a name), and **pauses itself** after the first failed or unconfirmed write until you resume. Only one run at a time (manual and automatic never overlap). |
| Duplicate write | Before writing, PayPal is asked whether the tracking number already exists; a second run transfers nothing twice. |
| Network exposure | Binds `127.0.0.1` only. Shop domain must be `*.myshopify.com`; only HTTPS is used. |
| Secrets in the repo | `.gitignore` covers `config.json`, tokens, logs, `.env*`. Test credentials in `tests/mock-apis.cjs` are obviously fake. |
| Code injection | No shell, no command field; JSON processing with a body limit. |
| Test hooks | The `*_BASE_URL` environment variables (for the local mock) are read from the environment only, never from the UI, and must be `https://host[:port]`. |

## Limitations
- No TLS on the local web UI (loopback binding; the device is the trust boundary). The access token sits in the browser's `localStorage`.
- Shopify's payment receipt format is not officially documented and may change; the tool treats it only as a lead and lets PayPal verify.
- Dev Dashboard client-credentials login requires app and shop in the same Shopify organization.
- Payments split over several PayPal captures are skipped (needs a manual look).
- This release was exercised against a local mock of PayPal and Shopify, not against the real services by a third party. Start in PayPal's sandbox.

## Reporting a problem
Please open a private security advisory on the repository rather than a public issue.
