# SYNTH.PAYPAL SYNC

**Project page:** [synthtechlabs.github.io/projects/paypal-sync](https://synthtechlabs.github.io/projects/paypal-sync/) · **All SYNTH.UNIVERSE tools:** [synthtechlabs.github.io](https://synthtechlabs.github.io/)

**Tracking sync Shopify → PayPal.** Reads tracking numbers from fulfilled Shopify orders
and writes them to the matching PayPal transaction (PayPal "Add Tracking"). This improves
seller protection and case handling at PayPal.

> Part of **SYNTH.UNIVERSE** · Status: **BETA** — installed and set up through the SYNTH.CONTROL launcher on a Galaxy Fold 7 (Termux, Node 24); **demo mode** (plan, confirmation gate) works. Live mode with your own PayPal/Shopify keys has not been tested in this release — use the dry-run plan first. Screenshots to follow.
> Runs standalone **or** as a tool inside the [SYNTH.CONTROL](https://github.com/SYNTHTECHLABS/synth-control) launcher (port **4918**).

## Two modes

- **Demo** (default): synthetic sample data, **no network**, no real push — for trying it out.
- **Live**: your own PayPal & Shopify credentials. All credentials stay **local** (`config.json`, 0600), never in the repo.

## How it runs safely

1. **Setup wizard** walks you through Mode → PayPal → Shopify → Options (with "Test connection").
2. **Create plan (dry run):** shows exactly which tracking number would go to which PayPal transaction — and what gets skipped (no tracking / no PayPal transaction / already tracked).
3. **Confirm & transfer:** the real push to PayPal happens **only** after an explicit confirmation (`confirm`), and you can deselect individual items.

## Installation

### Option A — via the Control Center (recommended)
Dashboard → **Universe** → *SYNTH.PAYPAL SYNC* → **Install** → **Start** → **Open**. Port **4918** (49xx series).

### Option B — standalone in Termux
```bash
pkg update && pkg install -y nodejs git
git clone https://github.com/SYNTHTECHLABS/synth-paypal-sync.git
cd synth-paypal-sync
bash install.sh
synth-paypal-sync start
# Browser: http://127.0.0.1:4918/  → setup wizard
```

## Credentials (live mode only)
You need a **PayPal REST app** (client ID + secret) and a **Shopify Admin API token**.
Step by step: **[docs/API-KEYS.md](docs/API-KEYS.md)**. In short:
- PayPal: developer.paypal.com → create app (sandbox for testing), enable Transaction Search.
- Shopify: Admin → develop apps → custom app, scopes `read_orders`, `read_fulfillments`.

## API
| Endpoint | Auth | Purpose |
|---|---|---|
| `GET /api/v1/health` | open | Status/version |
| `GET /api/v1/status` | open | Mode info (no secrets) + last summary |
| `GET /api/v1/config-info` | open | non-secret settings (mode, env, carrier …) |
| `POST /api/v1/setup-test` | Setup mode, Origin | Test connection (stores nothing) |
| `POST /api/v1/test-connection` | **Token** | Test connection with stored keys |
| `POST /api/v1/plan` | **Token** | Dry-run plan (demo or live) |
| `POST /api/v1/push` | **Token + `confirm:true`** | **live:** transfer tracking to PayPal |

## Testing and demos without real accounts
`tests/mock-apis.cjs` is a local HTTPS mock of the few PayPal and Shopify endpoints this tool calls. With it you can run live mode end to end (connection tests, plan, confirmed push) using obviously fake credentials, for screenshots, demos and CI:

```bash
node tests/mock-apis.cjs 4959 /tmp/mock-certs &
export SYNTH_PAYPAL_SYNC_PAYPAL_BASE_URL=https://127.0.0.1:4959 SYNTH_PAYPAL_SYNC_SHOPIFY_BASE_URL=https://127.0.0.1:4959 NODE_EXTRA_CA_CERTS=/tmp/mock-certs/cert.pem
```

The two `*_BASE_URL` variables are read from the environment only (never from the UI) and must be `https://host[:port]`. `bash tests/mock-flow.sh` runs this scenario as a test. Fake demo credentials are defined at the top of `tests/mock-apis.cjs`.

## Security / limitations
- Binds to `127.0.0.1` only; mutating actions require token + origin check.
- Secrets stay local (`~/.config/synth/paypal-sync/config.json`, 0600, `.gitignore`).
- Matching PayPal↔Shopify via reference (PayPal `invoice_id` = Shopify order number). **Always** review the dry run before the live push.
- PayPal transaction search: data only hours after payment, max. 31 days per query.

## License
[Apache-2.0](LICENSE) · see [NOTICE](NOTICE).
