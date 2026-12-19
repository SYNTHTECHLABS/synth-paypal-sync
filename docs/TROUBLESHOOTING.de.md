# Fehlersuche — SYNTH.PAYPAL SYNC

English: [TROUBLESHOOTING.md](TROUBLESHOOTING.md)

_Generated from the support page of the project site (single source). Edit there, not here._

## Häufige Probleme

### Die Termux-Installation oder `pkg` schlägt fehl.

Nimm Termux aus F-Droid oder von den GitHub-Releases, nicht aus dem Play Store. Die Play-Store-Version ist veraltet, ihre Paketquellen funktionieren nicht mehr. Danach `pkg update && pkg upgrade -y` ausführen.

### `node: command not found`.

Installiere Node.js mit `pkg install -y nodejs git`. Die Werkzeuge brauchen Node.js 18 oder neuer und sonst keine Pakete.

### Dashboard oder Einrichtungsassistent öffnet sich nicht.

Öffne die Adresse, die beim Start angezeigt wird, bei PayPal Sync zum Beispiel http://127.0.0.1:4918/. Sie funktioniert nur auf demselben Telefon, nie von einem anderen Gerät. Ist der Port belegt, läuft vermutlich noch eine andere Instanz: erst diese beenden oder im Assistenten einen anderen Port wählen.

### Das Dashboard fragt nach einem Zugriffstoken.

Das Token wurde am Ende der Einrichtung einmal angezeigt und steht in der config.json (bei PayPal Sync unter ~/.config/synth/paypal-sync/). Zeige nur diese Zeile mit `grep '"token"' ~/.config/synth/paypal-sync/config.json` und füge sie im Dashboard ein. Poste sie nirgends.

### Ich habe die Einrichtung falsch ausgefüllt und will neu beginnen.

Beende das Werkzeug, lösche die config.json (der Pfad steht in der Fehlermeldung oder in der README) und starte neu. Der Einrichtungsassistent kommt wieder. Deine Schlüssel liegen nur auf deinem Gerät, sonst ist nichts betroffen.

### „Live mode is selected, but the credentials were not entered“.

Die Einrichtung wurde im Live-Modus mit leeren PayPal- oder Shopify-Feldern beendet. Wiederhole die Einrichtung und fülle sie aus, oder wähle den Demo-Modus, um das Werkzeug ohne Konto auszuprobieren. Seit Version 0.3.0 lässt der Assistent leere Felder nicht mehr zu.

### Wie aktualisiere ich das Werkzeug?

Gehe in den Ordner, in den du das Werkzeug geklont hast, und führe `git pull` und danach `bash update.sh` aus. Es legt ein Backup an, ersetzt nur das Programm und macht bei einem Fehler alles rückgängig. Deine Einstellungen bleiben erhalten.

### Der Auto-Sync zeigt „paused“ (pausiert).

Die Automatik hält sich nach dem ersten fehlgeschlagenen oder unbestätigten Schreibvorgang selbst an und nennt dir im Dashboard den Grund. Prüfe es bei PayPal und drücke dann „Resume“. Das ist Absicht, damit sich ein Problem nie unbemerkt wiederholt.

### In der Vorschau werden Bestellungen übersprungen.

Jede übersprungene Bestellung steht mit Grund in der Liste: noch keine Sendungsnummer, nicht per PayPal bezahlt, Tracking schon bei PayPal, der Shopify-Beleg enthält keine PayPal-Referenz oder PayPal bestätigt die Zahlung nicht. Es wird nichts geraten, solche Bestellungen müssen von Hand bearbeitet werden.

## PayPal Sync: der Verbindungstest schlägt fehl

Drücke im Einrichtungsassistenten „Test connection“ für PayPal und für Shopify. Grün heißt: es funktioniert. Wenn nicht:

| | |
|---|---|
| PayPal: login failed | Client-ID und Secret vollständig kopiert? Sandbox-Schlüssel funktionieren nur mit der Umgebung Sandbox, Live-Schlüssel nur mit Live. |
| Shopify: token exchange failed (invalid_client) | Client-ID und Client-Secret müssen aus derselben installierten Dev-Dashboard-App stammen. Das Client-Secret ist kein Zugriffstoken. |
| Shopify: shop_not_permitted | App und Shop müssen zur selben Shopify-Organisation gehören. Erstelle die App in der Organisation, der der Shop gehört. |
| Shopify: verbunden, aber read_orders fehlt | Veröffentliche eine neue App-Version mit dem Scope read_orders und bestätige sie im Shop. |
| Shopify: HTTP 401 oder 403 mit altem Token | Das Token beginnt mit shpat_, die App ist installiert und hat den Scope read_orders. Nach Scope-Änderungen neu installieren und das neue Token kopieren. |

Schritt-für-Schritt-Anleitung zu den API-Schlüsseln: [API-KEYS.de.md](API-KEYS.de.md)

## Wo du Hilfe bekommst

- **Frage stellen** — [Diskussionen öffnen](https://github.com/SYNTHTECHLABS/synth-paypal-sync/discussions)
- **Problem melden** — [Issue eröffnen](https://github.com/SYNTHTECHLABS/synth-paypal-sync/issues/new/choose)
- **Privates und Geschäftliches** — [Kontakt](https://synthtechlabs.com/kontakt/)

**Das niemals posten:** Client-Secrets, Zugriffstokens (shpat_…), die Datei config.json, Screenshots mit sichtbaren Schlüsseln oder echte Bestell- und Kundendaten. Ist dir doch eines herausgerutscht, lösche den Beitrag und erzeuge im PayPal- oder Shopify-Dashboard ein neues Secret. Demodaten und Bilder des Einrichtungsassistenten kannst du gefahrlos zeigen.
