# Zugangsdaten beschaffen (PayPal & Shopify)

SYNTH.PAYPAL SYNC läuft im **Demo-Modus** ganz ohne diese Schritte. Für den **Live-Modus**
(echtes Tracking an PayPal schreiben) brauchst du einmalig zwei Zugänge. Alles bleibt **lokal
auf deinem Gerät** (`config.json`, 0600) — nichts wird hochgeladen oder in ein Repo gelegt.

> Reihenfolge-Tipp: zuerst **Sandbox** (PayPals Testumgebung) ausprobieren, dann auf **Live** umstellen.

---

## 1. PayPal — REST-App (Client-ID & Secret)

1. Einloggen auf <https://developer.paypal.com/dashboard/> (mit deinem normalen PayPal-Konto).
2. Oben zwischen **Sandbox** und **Live** wählen.
3. **Apps & Credentials → Create App**.
4. Name vergeben (z. B. „SYNTH Tracking Sync"), App-Typ **Merchant**.
5. Du erhältst **Client ID** und **Secret** → genau diese trägst du im Assistenten ein.

**Wichtig für den Tracking-Sync:**
- Die App braucht Zugriff auf **Transaction Search** (Reporting) und **Shipping/Tracking**.
  In „Features" der App **Transaction Search** aktivieren, falls vorhanden.
- Die **Transaktionssuche** liefert Daten erst einige Stunden nach der Zahlung und max. 31 Tage pro Abruf.
- Damit die Zuordnung klappt, sollte die **PayPal-Rechnungsnummer (invoice_id)** der
  **Shopify-Bestellnummer** entsprechen (bei den meisten Shopify-PayPal-Anbindungen der Fall).

---

## 2. Shopify — Custom App (Admin-API-Token)

1. Im **Shopify-Admin**: **Einstellungen → Apps und Vertriebskanäle → Apps entwickeln**
   (ggf. „Entwicklung von Apps erlauben" aktivieren).
2. **App erstellen** → Name z. B. „SYNTH Tracking Sync".
3. **Konfiguration → Admin API-Integration → Scopes** setzen:
   - `read_orders`
   - `read_fulfillments`
   - `read_merchant_managed_fulfillment_orders` *(falls vorhanden)*
4. **Installieren** → unter **API-Zugangsdaten** den **Admin API access token** kopieren
   (beginnt mit `shpat_`, wird nur **einmal** angezeigt).
5. Im Assistenten eintragen:
   - **Shop-Domain:** `deinshop.myshopify.com`
   - **Token:** der `shpat_…`-Wert
   - **API-Version:** Standard `2024-10` passt meist.

---

## 3. Im Assistenten verbinden

Beim Einrichten **Live** wählen → PayPal- und Shopify-Felder ausfüllen → jeweils
**„Verbindung testen"** drücken. Grün = passt. Dann **abschließen**.

Im Dashboard: **„Plan erstellen (Dry-Run)"** zeigt, was übertragen würde. Erst wenn das
stimmt, Haken bei der Bestätigung setzen und **„Tracking an PayPal übertragen"**.

---

## Sicherheit

- Client-Secret und Shopify-Token sind **Passwörter** — niemand sonst braucht sie.
- Sie liegen nur in `~/.config/synth/paypal-sync/config.json` (Rechte 0600) auf deinem Gerät.
- Diese Datei ist per `.gitignore` ausgeschlossen und darf **nie** committed oder geteilt werden.
- Scopes bewusst klein halten (nur lesen bei Shopify; PayPal schreibt ausschließlich Tracking).
- Verdacht auf Leak? Token im jeweiligen Dashboard **widerrufen** und neu erzeugen.
