# Obtaining credentials (PayPal & Shopify)

Deutsch: [API-KEYS.de.md](API-KEYS.de.md). The same steps, with German translation, are on the project page: <https://synthtechlabs.github.io/projects/paypal-sync/#api-keys>.

SYNTH.PAYPAL SYNC runs in **demo mode** without any of these steps. For **live mode**
(writing real tracking to PayPal) you need two credentials, set up once. Everything stays **local
on your device** (`config.json`, 0600) — nothing is uploaded or placed in a repo.

> Order tip: try PayPal's **sandbox** first, then switch to **live**.

---

## 1. PayPal — REST app (client ID & secret)

1. Log in at <https://developer.paypal.com/dashboard/> (with your normal PayPal account).
2. Switch between **Sandbox** and **Live** at the top.
3. **Apps & Credentials → Create App**.
4. Give it a name (e.g. "SYNTH Tracking Sync"), app type **Merchant**.
5. You receive a **Client ID** and **Secret** → these are exactly what you enter in the wizard.

The tool reads a payment (to confirm it) and adds tracking to it. It does **not** need Transaction Search.
If PayPal answers `403 / NOT_AUTHORIZED` later, check the app's enabled features in the dashboard.

---

## 2. Shopify — two ways

The tool only **reads orders** (scope `read_orders`). It never reads customer names, addresses or e-mails.

### 2a. New app from the Shopify Dev Dashboard (recommended)

Shopify no longer lets you create the old "custom apps" in the shop admin; new apps are created in the **Dev Dashboard**.
They give you a **Client ID** and a **Client secret**. The tool exchanges them for a short-lived Admin API token (about 24 hours) by itself and renews it when needed.

1. Open the Dev Dashboard (<https://dev.shopify.com/dashboard>) and sign in with the account of the **organization that owns your shop**.
2. **Apps → Create app**, give it a name (e.g. "SYNTH Tracking Sync").
3. In the app's **Access / Configuration**, add the scope **`read_orders`** (add `read_all_orders` only if you need orders older than 60 days). **Release** the app version.
4. **Install** the app on your shop and approve the permissions.
5. Open the app's **Settings** and copy the **Client ID** and the **Client secret**.
6. In the wizard choose *New app from the Shopify Dev Dashboard* and enter the shop domain (`yourshop.myshopify.com`), Client ID and Client secret.

> **Important:** this "client credentials" login only works when the **app and the shop belong to the same Shopify organization**.
> If you get `shop_not_permitted`, the app was created in a different organization than the shop's. Create the app in the shop owner's organization.
> Apps that serve shops of *other* merchants need the OAuth authorization-code flow with a public callback URL — this tool does not do that.

Shopify's own description: <https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens/client-credentials-grant>.
Menu names in the Dev Dashboard change from time to time; the Shopify documentation is the reference.

### 2b. Old custom app (Admin API token) — only if you already have one

If you created a custom app in the shop admin **before** Shopify stopped allowing it, its **Admin API access token** (`shpat_…`) keeps working.
In the wizard choose *Old custom app* and enter the shop domain and the token. Scope: `read_orders`.

---

## 3. Shipping carriers

You do not have to enter carriers. By default the carrier is **taken from Shopify** (the fulfillment's tracking company): DHL, DPD, GLS, UPS, Colissimo, … are translated to PayPal's carrier codes.
A carrier PayPal has no code for is sent as **Other** together with its name.
In the wizard (or later in the dashboard) you can choose **"always the same carrier"** instead, set a default for shipments where Shopify names none, and change the carrier of a single shipment in the preview before you transfer.

---

## 4. Connect in the wizard

During setup choose **Live** → fill in the PayPal and Shopify fields → press **"Test connection"** for each. Green = good. Then **finish**.

In the dashboard: **"Create preview (dry run)"** shows what would be transferred and why anything is skipped. Only once that
is correct, tick the confirmation and **"Transfer tracking to PayPal"**.

How the tool decides (for each Shopify order): it has a tracking number → it was paid with PayPal → the Shopify payment receipt carries a PayPal reference → **PayPal confirms** that payment (amount, currency, status) → the tracking number is **not yet at PayPal** → transfer. Each write is read back from PayPal.
Shopify's payment receipt format is not officially documented; if an order's receipt has no usable PayPal reference, the order is skipped and listed with that reason (nothing is guessed).

---

## If the connection test fails

| Message | What to check |
|---|---|
| PayPal: login failed | Client ID and Secret copied completely? Sandbox keys only work with environment *Sandbox*, live keys only with *Live*. |
| Shopify: token exchange failed `invalid_client` | Client ID and Client secret from the **same installed** Dev Dashboard app? The secret is not an access token. |
| Shopify: `shop_not_permitted` | App and shop must belong to the same Shopify organization (see 2a). |
| Shopify: connected, but `read_orders` missing | Release a new app version that includes `read_orders` and approve it in the shop. |
| Shopify: HTTP 401/403 with the legacy token | Token starts with `shpat_`, the app is installed, scope `read_orders` is granted. After changing scopes, reinstall and copy the new token. |
| Preview skips orders: "Shopify receipt has no PayPal reference" | Shopify did not store a PayPal ID for that payment. Nothing is guessed; add the tracking number in PayPal by hand for these. |
| Preview skips orders: "PayPal does not confirm this payment" | PayPal returned a different amount/currency/status for that reference. Check the order. |

---

## Security

- The client secret and tokens are **passwords** — nobody else needs them.
- They live only in `~/.config/synth/paypal-sync/config.json` (permissions 0600) on your device.
- This file is excluded via `.gitignore` and must **never** be committed or shared.
- Keep scopes deliberately small (Shopify read-only; PayPal only writes tracking).
- Suspect a leak? **Revoke / rotate** the secret in the respective dashboard.
