# Zugangsdaten besorgen (PayPal & Shopify)

**English:** [API-KEYS.md](API-KEYS.md) · Dieselben Schritte stehen auch auf der Projektseite: <https://synthtechlabs.github.io/de/projects/paypal-sync/#api-keys>.

SYNTH.PAYPAL SYNC läuft im **Demo-Modus** ganz ohne diese Schritte. Für den **Live-Modus** (echtes Tracking zu PayPal schreiben)
brauchst du zwei Zugangsdaten, die du einmal einrichtest. Alles bleibt **lokal auf deinem Gerät** (`config.json`, 0600) —
nichts wird hochgeladen oder in ein Repository gelegt.

> Reihenfolge-Tipp: Probiere zuerst PayPals **Sandbox**, danach **Live**.

---

## 1. PayPal — REST-App (Client-ID & Secret)

1. Melde dich bei <https://developer.paypal.com/dashboard/> an (mit deinem normalen PayPal-Konto).
2. Oben zwischen **Sandbox** und **Live** umschalten.
3. **Apps & Credentials → Create App**.
4. Einen Namen vergeben (z. B. „SYNTH Tracking Sync“), App-Typ **Merchant**.
5. Du erhältst eine **Client ID** und ein **Secret** → genau diese trägst du im Assistenten ein.

Das Werkzeug liest eine Zahlung (um sie zu bestätigen) und trägt Tracking dort ein. Es braucht **kein** Transaction Search.
Antwortet PayPal später mit `403 / NOT_AUTHORIZED`, prüfe im Dashboard die aktivierten Funktionen der App.

---

## 2. Shopify — zwei Wege

Das Werkzeug **liest nur Bestellungen** (Scope `read_orders`). Es liest nie Namen, Adressen oder E-Mails von Kunden.

### 2a. Neue App aus dem Shopify Dev Dashboard (empfohlen)

Shopify erlaubt das Anlegen der alten „Custom Apps“ im Shop-Admin nicht mehr; neue Apps entstehen im **Dev Dashboard**.
Sie liefern eine **Client-ID** und ein **Client-Secret**. Das Werkzeug tauscht sie selbst gegen ein kurzlebiges Admin-API-Token (etwa 24 Stunden) und erneuert es bei Bedarf.

1. Öffne das Dev Dashboard (<https://dev.shopify.com/dashboard>) und melde dich mit dem Konto der **Organisation an, der dein Shop gehört**.
2. **Apps → Create app**, Namen vergeben (z. B. „SYNTH Tracking Sync“).
3. Unter **Access / Configuration** den Scope **`read_orders`** hinzufügen (`read_all_orders` nur, wenn du Bestellungen älter als 60 Tage brauchst). Die App-Version **veröffentlichen (Release)**.
4. Die App im Shop **installieren** und die Berechtigungen bestätigen.
5. In den **Settings** der App **Client ID** und **Client secret** kopieren.
6. Im Assistenten *New app from the Shopify Dev Dashboard* wählen und Shop-Domain (`deinshop.myshopify.com`), Client-ID und Client-Secret eintragen.

> **Wichtig:** Dieser „client credentials“-Login funktioniert nur, wenn **App und Shop zur selben Shopify-Organisation gehören**.
> Kommt `shop_not_permitted`, wurde die App in einer anderen Organisation angelegt als der Shop. Lege sie in der Organisation des Shop-Inhabers an.
> Apps für Shops *anderer* Händler brauchen den OAuth-Autorisierungsablauf mit öffentlicher Callback-URL — das kann dieses Werkzeug nicht.

Shopifys eigene Beschreibung: <https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens/client-credentials-grant>.
Die Menünamen im Dev Dashboard ändern sich gelegentlich; maßgeblich ist die Shopify-Dokumentation.

### 2b. Alte Custom App (Admin-API-Token) — nur wenn du schon eine hast

Hast du eine Custom App im Shop-Admin angelegt, **bevor** Shopify das einstellte, funktioniert ihr **Admin-API-Zugriffstoken** (`shpat_…`) weiter.
Wähle im Assistenten *Old custom app* und trage Shop-Domain und Token ein. Scope: `read_orders`.

---

## 3. Versanddienstleister

Du musst keine Versanddienstleister eintragen. Standardmäßig wird der Dienstleister **aus Shopify übernommen** (Tracking-Unternehmen der Auslieferung): DHL, DPD, GLS, UPS, Colissimo, … werden in PayPals Codes übersetzt.
Einer, für den PayPal keinen Code hat, geht als **Other** mit seinem Namen hinaus.
Im Assistenten (oder später im Dashboard) kannst du stattdessen **„immer derselbe“** wählen, einen Standard für Sendungen ohne Angabe setzen und in der Vorschau einzelne Sendungen ändern.

---

## 4. Im Assistenten verbinden

Bei der Einrichtung **Live** wählen → PayPal- und Shopify-Felder ausfüllen → jeweils **„Test connection“** drücken. Grün = gut. Dann **abschließen**.

Im Dashboard: **„Create preview (dry run)“** zeigt, was übertragen würde und warum etwas übersprungen wird. Erst wenn das stimmt,
die Bestätigung anhaken und **„Transfer tracking to PayPal“** drücken.

So entscheidet das Werkzeug (je Shopify-Bestellung): Es gibt eine Sendungsnummer → bezahlt mit PayPal → der Shopify-Zahlungsbeleg trägt eine PayPal-Referenz → **PayPal bestätigt** die Zahlung (Betrag, Währung, Status) → die Sendungsnummer ist **noch nicht bei PayPal** → übertragen. Jeder Schreibvorgang wird bei PayPal zurückgelesen.
Das Format des Shopify-Zahlungsbelegs ist nicht offiziell dokumentiert; hat der Beleg einer Bestellung keine brauchbare PayPal-Referenz, wird sie übersprungen und mit diesem Grund aufgelistet (es wird nichts geraten).

---

## Wenn der Verbindungstest fehlschlägt

| Meldung | Was zu prüfen ist |
|---|---|
| PayPal: login failed | Client-ID und Secret vollständig kopiert? Sandbox-Schlüssel funktionieren nur mit der Umgebung *Sandbox*, Live-Schlüssel nur mit *Live*. |
| Shopify: token exchange failed `invalid_client` | Client-ID und Client-Secret aus **derselben installierten** Dev-Dashboard-App? Das Secret ist kein Zugriffstoken. |
| Shopify: `shop_not_permitted` | App und Shop müssen zur selben Shopify-Organisation gehören (siehe 2a). |
| Shopify: verbunden, aber `read_orders` fehlt | Eine neue App-Version mit `read_orders` veröffentlichen und im Shop bestätigen. |
| Shopify: HTTP 401/403 mit dem alten Token | Das Token beginnt mit `shpat_`, die App ist installiert, der Scope `read_orders` ist erteilt. Nach Scope-Änderungen neu installieren und das neue Token kopieren. |
| Vorschau überspringt Bestellungen: „Shopify receipt has no PayPal reference“ | Shopify hat zu dieser Zahlung keine PayPal-ID gespeichert. Es wird nichts geraten; trage das Tracking dafür von Hand bei PayPal ein. |
| Vorschau überspringt Bestellungen: „PayPal does not confirm this payment“ | PayPal meldet für diese Referenz einen anderen Betrag, eine andere Währung oder einen anderen Status. Prüfe die Bestellung. |

---

## Sicherheit

- Client-Secret und Tokens sind **Passwörter** — niemand sonst braucht sie.
- Sie liegen nur in `~/.config/synth/paypal-sync/config.json` (Rechte 0600) auf deinem Gerät.
- Die Datei ist per `.gitignore` ausgeschlossen und darf **nie** eingecheckt oder weitergegeben werden.
- Halte die Berechtigungen bewusst klein (Shopify nur lesen; PayPal schreibt nur Tracking).
- Verdacht auf einen Abfluss? Das Secret im jeweiligen Dashboard **widerrufen / erneuern**.
