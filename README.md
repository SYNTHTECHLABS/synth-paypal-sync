<p align="left"><a href="https://synthtechlabs.github.io/"><img src="docs/logo.png" width="84" alt="SYNTH Tech Labs"></a></p>

**English** · **[Deutsch](README.de.md)**

# SYNTH.PAYPAL SYNC

**Project page:** [synthtechlabs.github.io/projects/paypal-sync](https://synthtechlabs.github.io/projects/paypal-sync/) · **All SYNTH.UNIVERSE tools:** [synthtechlabs.github.io](https://synthtechlabs.github.io/) · **Help:** [support](https://synthtechlabs.github.io/support/)

**Tracking sync Shopify → PayPal.** Reads tracking numbers (and the carrier) from shipped Shopify orders,
finds the PayPal payment of each order, has **PayPal confirm** it, and adds the tracking to it (PayPal "Add Tracking").
This improves seller protection and case handling at PayPal.

> Part of **SYNTH.UNIVERSE** · Status: **ALPHA** — runs on a Galaxy Fold 7 (Termux, Node 24). **Demo mode** and the complete live flow against a local mock of PayPal and Shopify (`tests/mock-flow.sh`) are tested. Against the real PayPal/Shopify services this release has not been run by a third party — start in PayPal's sandbox and read the dry-run preview before you transfer anything.
> Runs standalone **or** as a tool inside the [SYNTH.CONTROL](https://github.com/SYNTHTECHLABS/synth-control) launcher (port **4918**).

<p align="center">
<img src="docs/screenshots/06-confirm.png" width="86%" alt="SYNTH.PAYPAL SYNC dashboard: preview with three shipments ready, carrier taken from Shopify, confirmation before the transfer">
</p>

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

All pictures show the demo with sample data and the local mock — no real accounts.

### Dashboard

<table>
<tr>
<td rowspan="2" width="34%" valign="top" align="center"><img src="docs/screenshots/05-preview.png" alt="Preview (dry run): three shipments ready, five skipped, each with the reason"><br><sub><b>1 · Preview</b><br>3 ready, 5 skipped — every skip has a reason</sub></td>
<td width="66%" align="center"><img src="docs/screenshots/06-confirm.png" alt="Review the preview, tick the confirmation, then transfer"><br><sub><b>2 · Confirm</b> — change a carrier if needed, tick the box, transfer</sub></td>
</tr>
<tr>
<td align="center"><img src="docs/screenshots/07-transferred.png" alt="After the transfer: 3 of 3 written to PayPal"><br><sub><b>3 · Done</b> — each write is read back from PayPal</sub></td>
</tr>
</table>

### Auto-sync

<p align="center">
<img src="docs/screenshots/08-auto-sync.png" width="80%" alt="Auto-sync card: mode, interval, acknowledgement, next run and run log"><br>
<sub>Mode and interval, the explicit acknowledgement for automatic transfer, next run and the log of the last runs</sub>
</p>

### Setup wizard

<table>
<tr>
<td width="50%" align="center"><img src="docs/screenshots/01-start.png" alt="Step 1: choose demo or live mode"><br><sub><b>1 · Demo or live</b></sub></td>
<td width="50%" align="center"><img src="docs/screenshots/02-paypal.png" alt="Connect PayPal and test the connection"><br><sub><b>2 · PayPal</b> — connect and test</sub></td>
</tr>
<tr>
<td align="center"><img src="docs/screenshots/03-shopify.png" alt="Connect Shopify with a Dev Dashboard app (Client ID and secret)"><br><sub><b>3 · Shopify</b> — Dev Dashboard app (Client ID + secret)</sub></td>
<td align="center"><img src="docs/screenshots/04-carrier.png" alt="Carrier from Shopify automatically, or one fixed carrier"><br><sub><b>4 · Carrier</b> — from Shopify, or one fixed carrier</sub></td>
</tr>
</table>

## Auto-sync (optional, off by default)
Instead of pressing a button you can let the tool check regularly. In the dashboard card **Auto-sync** choose a mode and an interval (5 minutes to 24 hours):

| Mode | What happens |
|---|---|
| **Off** (default) | Nothing runs by itself. |
| **Preview only** | Every N minutes a preview is created and shown on the dashboard. **Nothing is written to PayPal.** |
| **Transfer automatically** | Every N minutes the preview is created and what PayPal confirms is transferred. You have to tick an explicit acknowledgement once. |

The automatic transfer uses exactly the same safeguards as the manual one: PayPal must confirm the payment, anything already tracked is left alone, shipments with carrier "Other" but no name are held back for you, writes go one at a time, every write is read back, and the run stops at the first problem. After any failed or unconfirmed write the automation **pauses itself** and tells you why; it continues only when you press **Resume**. Each run is logged on the dashboard. The timer lives in the running app: if the app is stopped, nothing runs (and nothing is caught up wrongly — the next run simply looks at the current state).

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
| `GET /api/v1/autosync` | open | Auto-sync settings, next run, last runs (no secrets) |
| `POST /api/v1/autosync` | **Token** | Set mode (`off`/`preview`/`transfer`), `intervalMinutes`, `acknowledge`, `resume` |
| `POST /api/v1/autosync/run` | **Token** | Run the automation once now (needs mode ≠ off, not paused) |
| `GET /api/v1/last-plan` | open | The last stored preview |

## Testing and demos without real accounts
`tests/mock-apis.cjs` is a local HTTPS mock of the PayPal and Shopify endpoints this tool calls (Shopify token exchange + GraphQL, PayPal orders/captures/sale/trackers). With it you can run live mode end to end (connection tests, plan, confirmed push, second run) using obviously fake credentials, for screenshots, demos and CI:

```bash
node tests/mock-apis.cjs 4959 /tmp/mock-certs &
export SYNTH_PAYPAL_SYNC_PAYPAL_BASE_URL=https://127.0.0.1:4959 SYNTH_PAYPAL_SYNC_SHOPIFY_BASE_URL=https://127.0.0.1:4959 NODE_EXTRA_CA_CERTS=/tmp/mock-certs/cert.pem
```

The two `*_BASE_URL` variables are read from the environment only (never from the UI) and must be `https://host[:port]`. `bash tests/mock-flow.sh` runs this scenario as a test; `bash tests/auto-flow.sh` tests the auto-sync (preview-only writes nothing, acknowledgement gate, pause after a failed write, resume, no duplicates, the timer). Fake demo credentials are defined at the top of `tests/mock-apis.cjs`.

## Help
- **Questions and setup help:** [Discussions](https://github.com/SYNTHTECHLABS/synth-paypal-sync/discussions) — public, so the answer helps the next person too.
- **Something does not work:** [open an issue](https://github.com/SYNTHTECHLABS/synth-paypal-sync/issues/new/choose) and pick *Help with installation or setup*.
- **Common problems:** [Help & support](https://synthtechlabs.github.io/support/) and [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md).
- **Never post** client secrets, tokens, `config.json` or real order data.

## Security / limitations
- Binds to `127.0.0.1` only; mutating actions require token + origin check.
- Secrets stay local (`~/.config/synth/paypal-sync/config.json`, 0600, `.gitignore`).
- The tool reads **no customer data** from Shopify (no names, addresses, e-mails).
- The PayPal reference is taken from Shopify's payment receipt, whose format Shopify does not officially document. It is only a lead: PayPal must confirm amount, currency and status before anything is written. If a receipt has no usable reference the order is skipped.
- Shopify apps can read the last 60 days of orders unless they have the `read_all_orders` scope.
- Dev Dashboard "client credentials" login: app and shop must belong to the same Shopify organization.
- **Always** review the dry run before the live transfer. Use the automatic transfer only after you have watched the preview for a while (preview-only mode is made for that).

<!-- credits -->
## Credits

SYNTH.PAYPAL SYNC builds on the work of these projects. Thank you!

- [Termux](https://termux.dev/) — Termux contributors
- [Node.js](https://nodejs.org/) — OpenJS Foundation
- [PayPal REST API](https://developer.paypal.com/) — PayPal
- [Shopify Admin API](https://shopify.dev/) — Shopify

All credits: [synthtechlabs.github.io/credits/](https://synthtechlabs.github.io/credits/). Names and logos belong to their owners; this project is independent and not affiliated with them.
<!-- /credits -->

## License
[Apache-2.0](LICENSE) · see [NOTICE](NOTICE).
