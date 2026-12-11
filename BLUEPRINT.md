# BLUEPRINT — SYNTH.PAYPAL SYNC

## Kurz
Lokaler Referenz-Abgleich zwischen PayPal und Shopify: ordnet Zahlungen den Bestellungen zu
(über Bestellreferenz + Betrag) und zeigt Treffer, offene Posten und Betrags-Abweichungen.
**Dry-Run über synthetische Demo-Daten** — abhängigkeitsfrei, bindet 127.0.0.1.

## Problem/Nutzen
Im Shop-Alltag stimmen PayPal-Eingänge und Shopify-Bestellungen nicht immer sauber überein
(fehlende Referenz, Teilzahlung, falscher Betrag). Dieser Blueprint zeigt die Abgleich-Logik
als sichere Referenz: man sieht sofort, welche Zahlungen zugeordnet sind, welche offen bleiben
und wo Beträge abweichen — ohne je einen Live-Dienst zu berühren.

## Architektur
```
Browser (+Token) → src/server.js (src/synth-kit.js)
   demo/paypal-transactions.json  ┐
   demo/shopify-orders.json       ┴→ src/reconcile.js (rein, keine I/O)
   Report → in-memory + ~/.local/share/synth/paypal-sync/report.json (0600)
```
Abgleich (`reconcile`):
1. Shopify nach normalisierter Referenz indizieren (`#BF1234`-Muster, Fallback alphanumerisch).
2. Je PayPal-Txn: Referenz suchen → Betrag vergleichen (Toleranz 0,02 EUR, gleiche Währung).
3. Treffer → `matched`; Referenz passt, Betrag nicht → `discrepancies`; keine Referenz/keine
   Bestellung → `unmatchedPaypal`; nicht konsumierte Bestellungen → `unmatchedShopify`.

Zero-dep (nur Node-Standardmodule). Keine externen Prozesse, kein Netzwerk.

## Workflow (MVP)
Setup (nur Port) → Dashboard zeigt Demo-Txns/Bestellungen → **„Abgleich starten"** (Token) →
Report mit Zugeordnet/Abweichungen/Offen-PayPal/Offen-Shopify. `GET /api/v1/report` holt ihn erneut.

## Sicherheit
Siehe SECURITY.md. Kernregeln: keine API-Keys (weder gespeichert noch im Repo); nur synthetische
Demo-Daten; Token+Origin für `POST /api/v1/sync`; Loopback-Bindung; Live-Sync bewusst out of scope.

## Getestet
`tests/smoke.sh`: Health, Setup-Token, Demo-Daten geladen, 401 ohne Token, Dry-Run-Abgleich
(`matched>0` **und** mindestens ein offener Posten), `GET /api/v1/report`. Tool-frei, kein Netz.
Offen: reale PayPal-/Shopify-Exportformate (CSV/API), große Datenmengen, Mehrwährung, Teilzahlungen,
Gerätetest/Screenshots.

## Lizenz
`pending`. Eigener Code abhängigkeitsfrei (nur Node-Standardmodule).
