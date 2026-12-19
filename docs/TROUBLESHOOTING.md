# Troubleshooting — SYNTH.PAYPAL SYNC

Deutsch: [TROUBLESHOOTING.de.md](TROUBLESHOOTING.de.md)

_Generated from the support page of the project site (single source). Edit there, not here._

## Common problems

### The Termux installation or `pkg` fails.

Use Termux from F-Droid or from GitHub releases, not from the Play Store. The Play Store version is outdated and its package sources no longer work. Then run `pkg update && pkg upgrade -y`.

### `node: command not found`.

Install Node.js with `pkg install -y nodejs git`. The tools need Node.js 18 or newer and no other packages.

### The dashboard or setup wizard does not open.

Open the address shown when you start the tool, for example http://127.0.0.1:4918/ for PayPal Sync. It only works on the same phone, never from another device. If the port is taken, another instance is probably still running: stop it first, or set another port in the setup wizard.

### The dashboard asks for an access token.

The token was shown once at the end of the setup and is stored in config.json (~/.config/synth/paypal-sync/ for PayPal Sync). Show only that line with `grep '"token"' ~/.config/synth/paypal-sync/config.json` and paste it into the dashboard. Do not post the line anywhere.

### I filled in the setup wrongly and want to start again.

Stop the tool, delete config.json (its location is in the error message or in the README) and start the tool again. The setup wizard returns. Your keys are only on your device, so nothing else is affected.

### “Live mode is selected, but the credentials were not entered”.

The setup was finished in Live mode with empty PayPal or Shopify fields. Repeat the setup and fill them in, or choose Demo mode to try the tool without any account. Since version 0.3.0 the wizard no longer lets you finish with empty fields.

### How do I update the tool?

In the folder you cloned the tool into, run `git pull` and then `bash update.sh`. It makes a backup, replaces only the program and rolls back on an error. Your settings stay in place.

### Auto-sync says “paused”.

The automation stops itself after the first failed or unconfirmed write and tells you why on the dashboard. Check at PayPal, then press Resume. This is intentional so that a problem never repeats unnoticed.

### Orders are skipped in the preview.

Every skipped order is listed with its reason: no tracking number yet, not paid with PayPal, tracking already at PayPal, the Shopify receipt has no PayPal reference, or PayPal does not confirm the payment. Nothing is guessed, so such orders have to be handled by hand.

## PayPal Sync: the connection test fails

In the setup wizard press “Test connection” for PayPal and for Shopify. Green means it works. If not:

| | |
|---|---|
| PayPal: login failed | Client ID and Secret copied completely? Sandbox keys only work with the environment Sandbox, live keys only with Live. |
| Shopify: token exchange failed (invalid_client) | Client ID and Client secret must come from the same installed Dev Dashboard app. The client secret is not an access token. |
| Shopify: shop_not_permitted | App and shop must belong to the same Shopify organization. Create the app in the organization that owns the shop. |
| Shopify: connected, but read_orders is missing | Release a new app version that includes the scope read_orders and approve it in the shop. |
| Shopify: HTTP 401 or 403 with an old token | The token starts with shpat_, the app is installed and has the scope read_orders. After changing scopes, reinstall and copy the new token. |

Step-by-step guide to the API keys: [API-KEYS.md](API-KEYS.md)

## Where to get help

- **Ask a question** — [Open the discussions](https://github.com/SYNTHTECHLABS/synth-paypal-sync/discussions)
- **Report a problem** — [Open an issue](https://github.com/SYNTHTECHLABS/synth-paypal-sync/issues/new/choose)
- **Private or business matters** — [Contact](https://synthtechlabs.com/kontakt/)

**Never post these:** Client secrets, access tokens (shpat_…), the file config.json, screenshots that show keys, or real order and customer data. If you pasted one by accident, delete the post and create a new secret in the PayPal or Shopify dashboard. Demo data and the setup wizard screens are safe to share.
