# Security — SYNTH.PAYPAL SYNC

**Risiko-Einstufung: sensibel** (berührt konzeptionell Zahlungs-/Bestelldaten).

## Grundzusagen
- **Keine API-Keys gespeichert, keine im Repo.** Setup verlangt nur einen Port; es gibt kein
  Feld für PayPal-/Shopify-Zugangsdaten. Ein Live-Abgleich müsste Keys zur Laufzeit erhalten
  (nicht persistiert) — ist aber **nicht Teil dieses Blueprints**.
- **Nur synthetische Demo-Daten.** Alle Namen/E-Mails/Beträge/IDs sind erfunden
  (`Erika Mustermann`, `demo-kunde1@example.com`, `SHOP-5001`, `PPDEMO…`). Keine echten
  Kundendaten werden gelesen, gebündelt oder ausgegeben.
- **Live-Sync ist confirm-gated & out of scope.** Schreiben zu PayPal/Shopify ist produktiv und
  wird von diesem Blueprint nicht ausgeführt. Der einzige „Sync" ist eine reine Dry-Run-Berechnung
  über Demo-Daten (keine externen Aufrufe).

## Maßnahmen
| Risiko | Maßnahme |
|---|---|
| Unbefugte Aktion | `POST /api/v1/sync` erfordert Token (`X-Synth-Token`, timing-safe) **und** Origin-Check (nur Loopback:Port). |
| Datenabfluss | Kein Netzwerk-Code, keine externen Prozesse. Report enthält nur aus Demo-Daten abgeleitete Felder. |
| Secrets im Repo | `.gitignore` deckt `config.json`, `*.token`, `*.log`, `runtime.json`, `.env*`. Token nur unter `~/.config/synth/paypal-sync/` (0600). |
| Code-Injection | Keine Shell, kein freies Command-Feld; reine JSON-Verarbeitung mit Body-Limit (vom Kit). |
| Verwechslung Demo/Live | Dashboard + Setup kennzeichnen klar „Dry-Run / Demo-Daten"; `status()` meldet `mode:"dry-run"`. |

## Grenzen
- Kein TLS (Loopback-Bindung; Gerät = Vertrauensgrenze). Token im Browser-`localStorage`.
- Abgleich-Heuristik (Referenz `#BF…` + Betragstoleranz 0,02 EUR) ist bewusst einfach und für
  reale Exporte noch nicht gehärtet (Mehrwährung, Teilzahlungen, Gebühren/Refunds ausgeklammert).

## Vor Release
Secret-Scan (keine echten Mails/Namen); Demo-Daten prüfen; Gerätetest + Screenshots; Lizenz/Sichtbarkeit.
