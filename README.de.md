<p align="left"><a href="https://synthtechlabs.github.io/de/"><img src="docs/logo.png" width="84" alt="SYNTH Tech Labs"></a></p>

**[English](README.md)** · **Deutsch**

# SYNTH.PAYPAL SYNC

**Projektseite:** [synthtechlabs.github.io/de/projects/paypal-sync](https://synthtechlabs.github.io/de/projects/paypal-sync/) · **Alle SYNTH.UNIVERSE-Werkzeuge:** [synthtechlabs.github.io/de](https://synthtechlabs.github.io/de/) · **Hilfe:** [Hilfe & Support](https://synthtechlabs.github.io/de/support/)

**Sendungsnummern-Abgleich Shopify → PayPal.** Liest Sendungsnummern (und den Versanddienstleister) versandter Shopify-Bestellungen,
findet die PayPal-Zahlung jeder Bestellung, lässt sie **von PayPal bestätigen** und trägt das Tracking dort ein (PayPal „Add Tracking“).
Das verbessert den Verkäuferschutz und die Bearbeitung von Fällen bei PayPal.

> Teil von **SYNTH.UNIVERSE** · Status: **ALPHA** — läuft auf einem Galaxy Fold 7 (Termux, Node 24). Der **Demo-Modus** und der komplette Live-Ablauf gegen einen lokalen Mock von PayPal und Shopify (`tests/mock-flow.sh`) sind getestet. Gegen die echten Dienste PayPal/Shopify wurde diese Version noch nicht von Dritten betrieben — starte in der PayPal-Sandbox und lies die Vorschau, bevor du etwas überträgst.
> Läuft allein **oder** als Werkzeug im Launcher [SYNTH.CONTROL](https://github.com/SYNTHTECHLABS/synth-control) (Port **4918**).

<p align="center">
<img src="docs/screenshots/06-confirm.png" width="86%" alt="SYNTH.PAYPAL SYNC Dashboard: Vorschau mit drei bereiten Sendungen, Versanddienstleister aus Shopify, Bestätigung vor der Übertragung">
</p>

## Zwei Modi

- **Demo** (Standard): synthetische Beispieldaten, **kein Netzwerk**, kein echtes Schreiben — zum Ausprobieren.
- **Live**: deine eigenen PayPal- und Shopify-Zugangsdaten. Alle Zugangsdaten bleiben **lokal** (`config.json`, 0600), nie im Repository.

## So funktioniert es

Für jede Shopify-Bestellung fragt das Werkzeug in dieser Reihenfolge:

1. Gibt es eine **Sendungsnummer**? (noch nicht versendet → übersprungen)
2. Wurde **mit PayPal bezahlt**? (Karte oder anderes Gateway → übersprungen)
3. Enthält der Zahlungsbeleg von Shopify eine **PayPal-Referenz**? (keine → übersprungen, es wird nichts geraten)
4. **Bestätigt PayPal** diese Zahlung — gleicher Betrag, gleiche Währung, abgeschlossen?
5. Ist die Sendungsnummer **schon bei PayPal**? (dann bleibt sie unberührt)
6. Welcher **Versanddienstleister**? Aus Shopify übernommen (DHL, DPD, GLS, UPS, Colissimo, …) — oder dein fester Standard — oder deine Wahl für diese eine Sendung.

Übrig bleibt die **Vorschau (Probelauf)**. Das echte Schreiben zu PayPal geschieht **nur**, nachdem du bestätigt hast, eine Sendung nach der anderen, und jeder Schreibvorgang wird bei PayPal **zurückgelesen**. Ein zweiter Lauf überträgt dieselbe Sendungsnummer nie doppelt.

## Screenshots

Alle Bilder zeigen die Demo mit Beispieldaten und den lokalen Mock — keine echten Konten.

### Dashboard

<table>
<tr>
<td rowspan="2" width="34%" valign="top" align="center"><img src="docs/screenshots/05-preview.png" alt="Vorschau: drei Sendungen bereit, fünf übersprungen, jeweils mit Grund"><br><sub><b>1 · Vorschau</b><br>3 bereit, 5 übersprungen — jedes Überspringen hat einen Grund</sub></td>
<td width="66%" align="center"><img src="docs/screenshots/06-confirm.png" alt="Vorschau prüfen, Bestätigung anhaken, dann übertragen"><br><sub><b>2 · Bestätigen</b> — bei Bedarf Versanddienstleister ändern, Haken setzen, übertragen</sub></td>
</tr>
<tr>
<td align="center"><img src="docs/screenshots/07-transferred.png" alt="Nach der Übertragung: 3 von 3 in PayPal geschrieben"><br><sub><b>3 · Fertig</b> — jeder Schreibvorgang wird bei PayPal zurückgelesen</sub></td>
</tr>
</table>

### Auto-Sync

<p align="center">
<img src="docs/screenshots/08-auto-sync.png" width="80%" alt="Auto-Sync-Karte: Modus, Intervall, Zustimmung, nächster Lauf und Protokoll"><br>
<sub>Modus und Intervall, die ausdrückliche Zustimmung zur automatischen Übertragung, nächster Lauf und das Protokoll der letzten Läufe</sub>
</p>

### Einrichtungsassistent

<table>
<tr>
<td width="50%" align="center"><img src="docs/screenshots/01-start.png" alt="Schritt 1: Demo oder Live wählen"><br><sub><b>1 · Demo oder Live</b></sub></td>
<td width="50%" align="center"><img src="docs/screenshots/02-paypal.png" alt="PayPal verbinden und testen"><br><sub><b>2 · PayPal</b> — verbinden und testen</sub></td>
</tr>
<tr>
<td align="center"><img src="docs/screenshots/03-shopify.png" alt="Shopify mit einer Dev-Dashboard-App verbinden (Client-ID und Secret)"><br><sub><b>3 · Shopify</b> — Dev-Dashboard-App (Client-ID + Secret)</sub></td>
<td align="center"><img src="docs/screenshots/04-carrier.png" alt="Versanddienstleister automatisch aus Shopify oder fest"><br><sub><b>4 · Versanddienstleister</b> — aus Shopify oder fest</sub></td>
</tr>
</table>

## Auto-Sync (optional, standardmäßig aus)
Statt einen Knopf zu drücken, kannst du das Werkzeug regelmäßig prüfen lassen. In der Dashboard-Karte **Auto-sync** wählst du Modus und Intervall (5 Minuten bis 24 Stunden):

| Modus | Was passiert |
|---|---|
| **Off** (Standard) | Nichts läuft von allein. |
| **Preview only** | Alle N Minuten wird eine Vorschau erstellt und angezeigt. **Zu PayPal wird nichts geschrieben.** |
| **Transfer automatically** | Alle N Minuten wird die Vorschau erstellt und übertragen, was PayPal bestätigt. Du musst einmal ausdrücklich zustimmen. |

Die automatische Übertragung hat genau dieselben Sicherungen wie die manuelle: PayPal muss die Zahlung bestätigen, schon Getracktes bleibt unberührt, Sendungen mit Versanddienstleister „Other“ ohne Namen werden für dich zurückgehalten, es wird eine Sendung nach der anderen geschrieben, jeder Schreibvorgang wird zurückgelesen und beim ersten Problem hört der Lauf auf. Nach jedem fehlgeschlagenen oder unbestätigten Schreibvorgang **pausiert sich die Automatik selbst** und sagt dir den Grund; sie läuft erst weiter, wenn du **Resume** drückst. Jeder Lauf steht im Protokoll des Dashboards. Der Timer läuft in der laufenden App: Ist die App beendet, läuft nichts — der nächste Lauf schaut einfach auf den dann aktuellen Stand.

## Installation

### Variante A — über das Control Center (empfohlen)
Dashboard → **Universe** → *SYNTH.PAYPAL SYNC* → **Install** → **Start** → **Open**. Port **4918** (Serie 49xx).

### Variante B — allein in Termux
```bash
pkg update && pkg install -y nodejs git
git clone https://github.com/SYNTHTECHLABS/synth-paypal-sync.git
cd synth-paypal-sync
bash install.sh
synth-paypal-sync start
# Browser: http://127.0.0.1:4918/  → Einrichtungsassistent
```
Termux bitte aus F-Droid oder von den GitHub-Releases nehmen, nicht aus dem Play Store.

## Zugangsdaten (nur Live-Modus)
Du brauchst eine **PayPal-REST-App** (Client-ID + Secret) und eine **Shopify-App**.
Schritt für Schritt: **[docs/API-KEYS.de.md](docs/API-KEYS.de.md)**. Kurz:
- PayPal: developer.paypal.com → App erstellen (zum Testen Sandbox). Transaction Search ist nicht nötig.
- Shopify: im **Shopify Dev Dashboard** eine App mit dem Scope `read_orders` erstellen, im Shop installieren, **Client-ID + Client-Secret** kopieren (das Werkzeug tauscht sie selbst gegen ein kurzlebiges Token). App und Shop müssen in derselben Shopify-Organisation liegen. Alte Custom Apps mit `shpat_…`-Token funktionieren weiter.

## Versanddienstleister
Standardmäßig automatisch: Der Versanddienstleister kommt aus Shopify. Einer, für den PayPal keinen Code hat, geht als „Other“ mit seinem Namen hinaus. Im Assistenten oder Dashboard kannst du auf „immer derselbe“ umstellen, einen Standard für Sendungen ohne Angabe setzen und einzelne Sendungen in der Vorschau ändern.

## Hilfe
- **Fragen und Einrichtungshilfe:** [Diskussionen](https://github.com/SYNTHTECHLABS/synth-paypal-sync/discussions) — öffentlich, damit die Antwort auch anderen hilft.
- **Etwas funktioniert nicht:** [Issue eröffnen](https://github.com/SYNTHTECHLABS/synth-paypal-sync/issues/new/choose) und die Vorlage „Help with installation or setup“ wählen.
- **Häufige Probleme:** [Hilfe & Support](https://synthtechlabs.github.io/de/support/) und [docs/TROUBLESHOOTING.de.md](docs/TROUBLESHOOTING.de.md).
- **Poste niemals** Client-Secrets, Tokens, `config.json` oder echte Bestelldaten.

## Sicherheit / Grenzen
- Bindet nur an `127.0.0.1`; ändernde Aktionen brauchen Token + Origin-Prüfung.
- Geheimnisse bleiben lokal (`~/.config/synth/paypal-sync/config.json`, 0600, `.gitignore`).
- Das Werkzeug liest **keine Kundendaten** aus Shopify (keine Namen, Adressen, E-Mails).
- Die PayPal-Referenz stammt aus dem Zahlungsbeleg von Shopify, dessen Format Shopify nicht offiziell dokumentiert. Sie ist nur ein Hinweis: PayPal muss Betrag, Währung und Status bestätigen, bevor etwas geschrieben wird. Hat ein Beleg keine brauchbare Referenz, wird die Bestellung übersprungen.
- Shopify-Apps lesen ohne den Scope `read_all_orders` nur die letzten 60 Tage.
- Dev-Dashboard-„client credentials“-Login: App und Shop müssen zur selben Shopify-Organisation gehören.
- Prüfe **immer** den Probelauf, bevor du live überträgst. Nutze die automatische Übertragung erst, nachdem du die Vorschau eine Weile beobachtet hast (dafür gibt es den Modus „Preview only“).

## Danksagung
SYNTH.PAYPAL SYNC baut auf der Arbeit dieser Projekte auf. Danke!

- [Termux](https://termux.dev/) — Termux contributors
- [Node.js](https://nodejs.org/) — OpenJS Foundation
- [PayPal REST API](https://developer.paypal.com/) — PayPal
- [Shopify Admin API](https://shopify.dev/) — Shopify

Alle Danksagungen: [synthtechlabs.github.io/de/credits](https://synthtechlabs.github.io/de/credits/). Namen und Logos gehören ihren Inhabern; dieses Projekt ist unabhängig und steht in keiner Verbindung zu ihnen.

## Lizenz
[Apache-2.0](LICENSE) · siehe [NOTICE](NOTICE).
