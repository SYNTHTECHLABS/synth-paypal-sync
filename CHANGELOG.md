# Changelog — SYNTH.PAYPAL SYNC

## [0.2.0] — 2026-12-11 — BETA
Aus dem reinen Demo-Abgleich wird ein **Tracking-Sync Shopify → PayPal** mit Einrichtungsassistent.

### Neu
- **Einrichtungsassistent** (web/setup.html): Modus (Demo/Live) → PayPal → Shopify → Optionen,
  mit „Verbindung testen" (neuer Setup-Hook `onSetupTest`, Origin-geprüft, speichert nichts).
- **Zwei Datenquellen:** Demo (synthetisch, kein Netzwerk) und Live (eigene Keys, nur lokal in config.json 0600).
- **PayPal-/Shopify-Clients** (`src/paypal.js`, `src/shopify.js`, `src/httpc.js`) — abhängigkeitsfrei:
  OAuth, Transaktionssuche, Shopify-Bestellabruf mit Tracking, `trackers-batch` (Add Tracking).
- **Plan/Push-Trennung** (`src/tracksync.js`): Dry-Run-Plan (toPush/skipped mit Gründen), Push nur mit `confirm:true`, Einzelauswahl.
- Neue Endpunkte: `POST /api/v1/plan`, `POST /api/v1/push`, `POST /api/v1/test-connection`, `GET /api/v1/config-info`.
- Doku `docs/API-KEYS.md` (PayPal-REST-App + Shopify-Custom-App beschaffen). Port auf 4918; Apache-2.0.

### Sicherheit
- Secrets nur lokal (config.json, `.gitignore`); Push ist bestätigungspflichtig; Demo-Modus macht keinen Netzwerkzugriff (per Smoke-Test geprüft).

## [0.1.0] — 2026-12-09 — BETA (Test offen)
Erster Blueprint-Build auf `synth-kit.js`. Abgeleitet als **sauberer Referenz-Nachbau** aus einem
produktiven PayPal/Shopify-Abgleich — ausschließlich die API-/Abgleich-*Struktur* wurde studiert,
**keine** echten Daten/Keys übernommen.

### Neu
- Reine Abgleich-Logik `src/reconcile.js` (Referenz-Normalisierung + Betragstoleranz 0,02 EUR).
- Gebündelte synthetische Demo-Daten (7 PayPal-Txns, 6 Shopify-Bestellungen) mit Treffern,
  offenen Posten und einer Betrags-Abweichung.
- Endpunkte: `GET /api/v1/orders`, `POST /api/v1/sync` (Token, Dry-Run), `GET /api/v1/report`.
- Dashboard (Demo-Listen, „Abgleich starten", Report mit matched/unmatched/discrepancy), Setup-Wizard, CLI, Installer.
- Smoke-Test (Token-Gate, matched>0 + offener Posten, Report-Endpoint), tool-frei/kein Netz.

### Offen
Reale PayPal-/Shopify-Exportformate (CSV/API), Mehrwährung/Teilzahlungen/Gebühren, Gerätetest, Screenshots, Lizenz/Sichtbarkeit.
