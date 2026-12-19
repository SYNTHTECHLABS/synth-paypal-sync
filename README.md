<p align="left"><a href="https://synthtechlabs.github.io/"><img src="docs/logo.png" width="84" alt="SYNTH Tech Labs"></a></p>

# SYNTH.PAYPAL SYNC

**Project page:** [synthtechlabs.github.io/projects/paypal-sync](https://synthtechlabs.github.io/projects/paypal-sync/) · **All SYNTH.UNIVERSE tools:** [synthtechlabs.github.io](https://synthtechlabs.github.io/)

**Tracking sync Shopify → PayPal.** Reads tracking numbers (and the carrier) from shipped Shopify orders,
finds the PayPal payment of each order, has **PayPal confirm** it, and adds the tracking to it (PayPal "Add Tracking").
This improves seller protection and case handling at PayPal.

> Part of **SYNTH.UNIVERSE** · Status: **BETA** — runs on a Galaxy Fold 7 (Termux, Node 24). **Demo mode** and the complete live flow against a local mock of PayPal and Shopify (`tests/mock-flow.sh`) are tested. Against the real PayPal/Shopify services this release has not been run by a third party — start in PayPal's sandbox and read the dry-run preview before you transfer anything.
> Runs standalone **or** as a tool inside the [SYNTH.CONTROL](https://github.com/SYNTHTECHLABS/synth-control) launcher (port **4918**).

## Two modes

- **Demo** (default): synthetic sample data, **no network**, no real push — for trying it out.
- **Live**: your own PayPal & Shopify credentials. All credentials stay **local** (`config.json`, 0600), never in the repo.

## How it works

For every Shopify order the tool asks, in this order:

1. Is there a **tracking number**? (not shipped yet → skipped)
2. Was it **paid with PayPal**? (card / other gateway → skipped)
3. Does Shopify's payment receipt contain a **PayPal reference**? (none → skipped, nothing is guessed)
4. Does **PayPal confirm** that payment — same amount, currency, completed?
5. Is the tracking number **already at PayPal**? (then it is left alone)
6. Which **carrier**? Taken from Shopify (DHL, DPD, GLS, UPS, Colissimo, …) — or your fixed default — or your choice for that one shipment.

What remains is the **preview (dry run)**. The real write to PayPal happens **only** after you confirm, one shipment at a time, and each write is **read back** from PayPal. Running it again never transfers the same tracking twice.

## Screenshots

Setup wizard (demo data and the local mock, no real accounts):

<p>
<img src="docs/screenshots/01-start.png" width="49%" alt="Step 1: choose demo or live mode">
<img src="docs/screenshots/02-paypal.png" width="49%" alt="Connect PayPal and test the connection">
<img src="docs/screenshots/03-shopify.png" width="49%" alt="Connect Shopify with a Dev Dashboard app (Client ID and secret)">
<img src="docs/screenshots/04-carrier.png" width="49%" alt="Carrier from Shopify automatically, or one fixed carrier">
</p>

Dashboard (preview, confirmation, result):

<p>
<img src="docs/screenshots/05-preview.png" width="49%" alt="Preview: three shipments ready to transfer, five skipped with the reason">
<img src="docs/screenshots/06-confirm.png" width="49%" alt="Review the preview, tick the confirmation, then transfer">
<img src="docs/screenshots/07-transferred.png" width="49%" alt="After the transfer: 3 of 3 written to PayPal">
</p>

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
You need a **PayPal REST app** (client ID + secret) and a **Shopify app**.
Step by step: **[docs/API-KEYS.md](docs/API-KEYS.md)**. In short:
- PayPal: developer.paypal.com → create app (sandbox for testing). No Transaction Search needed.
- Shopify: create an app in the **Shopify Dev Dashboard** with the scope `read_orders`, install it on your shop, copy **Client ID + Client secret** (the tool exchanges them for a short-lived token itself). The app and the shop must be in the same Shopify organization. Old custom apps with a `shpat_…` token still work.

## Carriers
Automatic by default: the carrier comes from Shopify. A carrier PayPal has no code for goes out as "Other" with its name. In the wizard or dashboard you can switch to "always the same carrier", set a default for shipments without a carrier, and change single shipments in the plan.

## API
| Endpoint | Auth | Purpose |
|---|---|---|
| `GET /api/v1/health` | open | Status/version |
| `GET /api/v1/status` | open | Mode info (no secrets) + last summary |
| `POST /api/v1/carrier-settings` | **Token** | Carrier mode (auto/fixed) and default carrier |
| `GET /api/v1/config-info` | open | non-secret settings (mode, env, carrier …) |
| `POST /api/v1/setup-test` | Setup mode, Origin | Test connection (stores nothing) |
| `POST /api/v1/test-connection` | **Token** | Test connection with stored keys |
| `POST /api/v1/plan` | **Token** | Dry-run preview (demo or live) |
| `POST /api/v1/push` | **Token + `confirm:true`** | **live:** transfer tracking to PayPal (optional `items`, per-shipment `carriers`) |

## Testing and demos without real accounts
`tests/mock-apis.cjs` is a local HTTPS mock of the PayPal and Shopify endpoints this tool calls (Shopify token exchange + GraphQL, PayPal orders/captures/sale/trackers). With it you can run live mode end to end (connection tests, plan, confirmed push, second run) using obviously fake credentials, for screenshots, demos and CI:

```bash
node tests/mock-apis.cjs 4959 /tmp/mock-certs &
export SYNTH_PAYPAL_SYNC_PAYPAL_BASE_URL=https://127.0.0.1:4959 SYNTH_PAYPAL_SYNC_SHOPIFY_BASE_URL=https://127.0.0.1:4959 NODE_EXTRA_CA_CERTS=/tmp/mock-certs/cert.pem
```

The two `*_BASE_URL` variables are read from the environment only (never from the UI) and must be `https://host[:port]`. `bash tests/mock-flow.sh` runs this scenario as a test. Fake demo credentials are defined at the top of `tests/mock-apis.cjs`.

## Security / limitations
- Binds to `127.0.0.1` only; mutating actions require token + origin check.
- Secrets stay local (`~/.config/synth/paypal-sync/config.json`, 0600, `.gitignore`).
- The tool reads **no customer data** from Shopify (no names, addresses, e-mails).
- The PayPal reference is taken from Shopify's payment receipt, whose format Shopify does not officially document. It is only a lead: PayPal must confirm amount, currency and status before anything is written. If a receipt has no usable reference the order is skipped.
- Shopify apps can read the last 60 days of orders unless they have the `read_all_orders` scope.
- Dev Dashboard "client credentials" login: app and shop must belong to the same Shopify organization.
- **Always** review the dry run before the live transfer.

## License
[Apache-2.0](LICENSE) · see [NOTICE](NOTICE).
