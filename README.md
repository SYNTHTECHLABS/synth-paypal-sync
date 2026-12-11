# SYNTH.PAYPAL SYNC

**Tracking-Sync Shopify → PayPal.** Liest Tracking-Nummern aus erfüllten Shopify-Bestellungen
und schreibt sie an die passende PayPal-Transaktion (PayPal „Add Tracking"). Das verbessert
Verkäuferschutz und Fallbearbeitung bei PayPal.

> Teil von **SYNTH.UNIVERSE** · Status: **BETA** (Demo-Pfad getestet, Smoke-Test grün).
> Läuft eigenständig **oder** als Tool im [SYNTH.CONTROL](https://github.com/SYNTHTECHLABS/synth-control) Launcher (Port **4918**).

## Zwei Modi

- **Demo** (Standard): synthetische Beispieldaten, **kein Netzwerk**, kein echter Push — zum Ausprobieren.
- **Live**: deine eigenen PayPal- & Shopify-Zugänge. Alle Zugangsdaten bleiben **lokal** (`config.json`, 0600), nie im Repo.

## So läuft es sicher ab

1. **Einrichtungsassistent** führt durch Modus → PayPal → Shopify → Optionen (mit „Verbindung testen").
2. **Plan erstellen (Dry-Run):** zeigt genau, welche Tracking-Nummer an welche PayPal-Transaktion ginge — und was übersprungen wird (kein Tracking / keine PayPal-Transaktion / schon hinterlegt).
3. **Bestätigen & übertragen:** Der echte Push an PayPal passiert **nur** nach ausdrücklicher Bestätigung (`confirm`), und du kannst einzelne Positionen abwählen.

## Installation

### Variante A — über das Control Center (empfohlen)
Dashboard → **Universe** → *SYNTH.PAYPAL SYNC* → **Installieren** → **Starten** → **Öffnen**. Port **4918** (49xx-Serie).

### Variante B — eigenständig in Termux
```bash
pkg update && pkg install -y nodejs git
git clone https://github.com/SYNTHTECHLABS/synth-paypal-sync.git
cd synth-paypal-sync
bash install.sh
synth-paypal-sync start
# Browser: http://127.0.0.1:4918/  → Einrichtungsassistent
```

## Zugangsdaten (nur Live-Modus)
Du brauchst eine **PayPal-REST-App** (Client-ID + Secret) und einen **Shopify-Admin-API-Token**.
Schritt-für-Schritt: **[docs/API-KEYS.md](docs/API-KEYS.md)**. Kurz:
- PayPal: developer.paypal.com → App anlegen (Sandbox zum Testen), Transaction Search aktivieren.
- Shopify: Admin → Apps entwickeln → Custom App, Scopes `read_orders`, `read_fulfillments`.

## API
| Endpoint | Auth | Zweck |
|---|---|---|
| `GET /api/v1/health` | offen | Status/Version |
| `GET /api/v1/status` | offen | Modus-Infos (ohne Secrets) + letzte Zusammenfassung |
| `GET /api/v1/config-info` | offen | nicht-geheime Einstellungen (Modus, Env, Carrier …) |
| `POST /api/v1/setup-test` | Setup-Modus, Origin | Verbindung testen (speichert nichts) |
| `POST /api/v1/test-connection` | **Token** | Verbindung mit gespeicherten Keys testen |
| `POST /api/v1/plan` | **Token** | Dry-Run-Plan (demo oder live) |
| `POST /api/v1/push` | **Token + `confirm:true`** | **produktiv:** Tracking an PayPal übertragen |

## Sicherheit / Grenzen
- Bindet nur `127.0.0.1`; verändernde Aktionen brauchen Token + Origin-Check.
- Secrets nur lokal (`~/.config/synth/paypal-sync/config.json`, 0600, `.gitignore`).
- Zuordnung PayPal↔Shopify über Referenz (PayPal `invoice_id` = Shopify-Bestellnummer). Vor dem Live-Push **immer** den Dry-Run prüfen.
- PayPal-Transaktionssuche: Daten erst Stunden nach Zahlung, max. 31 Tage pro Abruf.

## Lizenz
[Apache-2.0](LICENSE) · siehe [NOTICE](NOTICE).
