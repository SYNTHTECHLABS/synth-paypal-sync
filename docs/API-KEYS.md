# Obtaining credentials (PayPal & Shopify)

The same steps, with German translation and screenshots-ready layout, are on the project page: <https://synthtechlabs.github.io/projects/paypal-sync/#api-keys>.

SYNTH.PAYPAL SYNC runs in **demo mode** without any of these steps. For **live mode**
(writing real tracking to PayPal) you need two credentials, set up once. Everything stays **local
on your device** (`config.json`, 0600) — nothing is uploaded or placed in a repo.

> Order tip: try **sandbox** first (PayPal's test environment), then switch to **live**.

---

## 1. PayPal — REST app (client ID & secret)

1. Log in at <https://developer.paypal.com/dashboard/> (with your normal PayPal account).
2. Switch between **Sandbox** and **Live** at the top.
3. **Apps & Credentials → Create App**.
4. Give it a name (e.g. "SYNTH Tracking Sync"), app type **Merchant**.
5. You receive a **Client ID** and **Secret** → these are exactly what you enter in the wizard.

**Important for the tracking sync:**
- The app needs access to **Transaction Search** (reporting) and **Shipping/Tracking**.
  Enable **Transaction Search** under the app's "Features" if available.
- The **transaction search** only returns data a few hours after payment and max. 31 days per query.
- For matching to work, the **PayPal invoice number (invoice_id)** should match the
  **Shopify order number** (the case with most Shopify-PayPal integrations).

---

## 2. Shopify — custom app (Admin API token)

1. In the **Shopify Admin**: **Settings → Apps and sales channels → Develop apps**
   (enable "Allow custom app development" if needed).
2. **Create an app** → name e.g. "SYNTH Tracking Sync".
3. **Configuration → Admin API integration → Scopes**, set:
   - `read_orders`
   - `read_fulfillments`
   - `read_merchant_managed_fulfillment_orders` *(if available)*
4. **Install** → under **API credentials** copy the **Admin API access token**
   (starts with `shpat_`, shown only **once**).
5. Enter in the wizard:
   - **Shop domain:** `yourshop.myshopify.com`
   - **Token:** the `shpat_…` value
   - **API version:** the default `2024-10` usually fits.

---

## 3. Connect in the wizard

During setup choose **Live** → fill in the PayPal and Shopify fields → press
**"Test connection"** for each. Green = good. Then **finish**.

In the dashboard: **"Create plan (dry run)"** shows what would be transferred. Only once that
is correct, tick the confirmation and **"Transfer tracking to PayPal"**.

---

## If the connection test fails

| Message | What to check |
|---|---|
| PayPal: token request fails | Client ID and Secret copied completely? Sandbox keys only work with environment *Sandbox*, live keys only with *Live*. |
| Shopify: "rejects the token (401/403)" | Token starts with `shpat_`, the app is **installed**, the scopes `read_orders` and `read_fulfillments` are ticked, and the shop domain is `yourshop.myshopify.com`. After changing scopes, install the app again and copy the new token. |
| Plan shows "no PayPal transaction found" | PayPal returns transactions only a few hours after payment; the invoice number must equal the Shopify order number. |

---

## Security

- The client secret and Shopify token are **passwords** — nobody else needs them.
- They live only in `~/.config/synth/paypal-sync/config.json` (permissions 0600) on your device.
- This file is excluded via `.gitignore` and must **never** be committed or shared.
- Keep scopes deliberately small (read-only for Shopify; PayPal only writes tracking).
- Suspect a leak? **Revoke** the token in the respective dashboard and generate a new one.
