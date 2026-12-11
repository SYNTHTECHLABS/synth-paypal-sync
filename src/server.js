#!/usr/bin/env node
'use strict';
/*
 * SYNTH.PAYPAL SYNC — Tracking-Sync Shopify -> PayPal (Blueprint).
 * Liest Tracking-Nummern aus erfüllten Shopify-Bestellungen und schreibt sie an die
 * passende PayPal-Transaktion (PayPal "Add Tracking" / trackers-batch).
 *
 * SICHERHEIT / ABLAUF:
 *  - Zwei Datenquellen: DEMO (gebündelte synthetische Daten, KEIN Netzwerk) und LIVE (eigene Keys).
 *  - Keys kommen NUR aus der lokalen config.json (Setup-Assistent), 0600, nie im Repo.
 *  - Immer erst PLAN (Dry-Run). Der echte Push an PayPal ist eine PRODUKTIVE Aktion und
 *    läuft NUR mit { confirm:true } über POST /api/v1/push.
 */
const fs = require('fs');
const path = require('path');
const kit = require('./synth-kit');
const paypal = require('./paypal');
const shopify = require('./shopify');
const { buildPlan, toPaypalBatch, CARRIERS } = require('./tracksync');

const app = kit.create({ slug: 'paypal-sync', name: 'SYNTH.PAYPAL SYNC', version: '0.2.0', defaultPort: 4918, webDir: path.join(__dirname, '..', 'web') });

const DEMO_DIR = path.join(__dirname, '..', 'demo');
const PLAN_FILE = path.join(app.DATA_DIR, 'last-plan.json');
const PUSH_FILE = path.join(app.DATA_DIR, 'last-push.json');

function loadDemo(name, fb) { try { return JSON.parse(fs.readFileSync(path.join(DEMO_DIR, name), 'utf8')); } catch (e) { return fb; } }
function demoData() { return { paypal: loadDemo('paypal-transactions.json', []), shopify: loadDemo('shopify-orders.json', []) }; }

// Nicht-geheime Sicht auf die Konfiguration (für Dashboard). Secrets werden NIE ausgegeben.
function safeInfo(cfg) {
  cfg = cfg || {};
  return {
    dataSource: cfg.dataSource || 'demo',
    paypalEnv: cfg.paypalEnv || 'sandbox',
    shopDomain: cfg.shopDomain || '',
    shopifyApiVersion: cfg.shopifyApiVersion || '2024-10',
    defaultCarrier: cfg.defaultCarrier || 'OTHER',
    lookbackDays: Number(cfg.lookbackDays || 31),
    hasPaypalKeys: !!(cfg.paypalClientId && cfg.paypalSecret),
    hasShopifyKeys: !!(cfg.shopDomain && cfg.shopifyToken),
    carriers: CARRIERS
  };
}

// Daten je nach Quelle beschaffen.
async function gather(cfg) {
  if ((cfg && cfg.dataSource) === 'live') {
    const end = new Date();
    const start = new Date(end.getTime() - Number(cfg.lookbackDays || 31) * 86400000);
    const [orders, token] = [
      await shopify.fetchFulfilledOrders(cfg.shopDomain, cfg.shopifyToken, cfg.shopifyApiVersion),
      await paypal.getToken(cfg.paypalEnv, cfg.paypalClientId, cfg.paypalSecret)
    ];
    const txns = await paypal.searchTransactions(cfg.paypalEnv, token, start.toISOString(), end.toISOString());
    return { source: 'live', paypal: txns, shopify: orders };
  }
  const d = demoData();
  return { source: 'demo', paypal: d.paypal, shopify: d.shopify };
}

function planFrom(data, cfg) {
  const plan = buildPlan(data.paypal, data.shopify, { defaultCarrier: (cfg && cfg.defaultCarrier) || 'OTHER' });
  plan.source = data.source;
  plan.generatedAt = app.nowIso();
  plan.counts = { paypal: data.paypal.length, shopify: data.shopify.length };
  return plan;
}

const APP_DEF = {
  onSetup(body) {
    const b = body || {};
    const src = (b.dataSource === 'live') ? 'live' : 'demo';
    const out = {
      dataSource: src,
      paypalEnv: (b.paypalEnv === 'live') ? 'live' : 'sandbox',
      defaultCarrier: (CARRIERS.includes(String(b.defaultCarrier)) ? b.defaultCarrier : 'OTHER'),
      lookbackDays: Math.min(31, Math.max(1, Number(b.lookbackDays) || 31)),
      shopifyApiVersion: String(b.shopifyApiVersion || '2024-10')
    };
    // Keys nur im Live-Modus speichern (lokal, 0600). Leere Felder nicht überschreiben-löschen hier: Setup ist Erststart.
    if (src === 'live') {
      out.paypalClientId = String(b.paypalClientId || '').trim();
      out.paypalSecret = String(b.paypalSecret || '').trim();
      out.shopDomain = shopify.normShop(b.shopDomain || '');
      out.shopifyToken = String(b.shopifyToken || '').trim();
    }
    return out;
  },

  // Verbindungstest während der Einrichtung (speichert nichts).
  async onSetupTest(body) {
    const b = body || {};
    const target = b.target || 'both';
    const res = {};
    if (target === 'paypal' || target === 'both') res.paypal = await paypal.ping(b.paypalEnv, b.paypalClientId, b.paypalSecret);
    if (target === 'shopify' || target === 'both') res.shopify = await shopify.ping(b.shopDomain, b.shopifyToken, b.shopifyApiVersion);
    return { tests: res };
  },

  async status() {
    const cfg = app.loadConfig() || {};
    const info = safeInfo(cfg);
    const lastPlan = app.readJson(PLAN_FILE, null);
    const lastPush = app.readJson(PUSH_FILE, null);
    return {
      mode: 'dry-run-first',
      info,
      lastPlan: lastPlan ? { generatedAt: lastPlan.generatedAt, source: lastPlan.source, summary: lastPlan.summary } : null,
      lastPush: lastPush ? { at: lastPush.at, source: lastPush.source, pushed: lastPush.pushed, failed: lastPush.failed } : null
    };
  },

  async routes(ctx) {
    const { res, method, pathname, json, readBody, req, config } = ctx;
    const cfg = config || app.loadConfig() || {};

    // Nicht-geheime Konfig-Infos
    if (method === 'GET' && pathname === '/api/v1/config-info') { json(res, 200, { ok: true, info: safeInfo(cfg) }); return true; }

    // Demo-Rohdaten (nur im Demo-Modus sinnvoll)
    if (method === 'GET' && pathname === '/api/v1/orders') {
      if ((cfg.dataSource || 'demo') === 'live') { json(res, 200, { ok: true, source: 'live', hint: 'Im Live-Modus Daten über POST /api/v1/plan abrufen.' }); return true; }
      const d = demoData();
      json(res, 200, { ok: true, source: 'demo', paypal: d.paypal, shopify: d.shopify, counts: { paypal: d.paypal.length, shopify: d.shopify.length } });
      return true;
    }

    // Verbindungstest mit GESPEICHERTEN Keys (Token-gated)
    if (method === 'POST' && pathname === '/api/v1/test-connection') {
      const out = {};
      out.paypal = await paypal.ping(cfg.paypalEnv, cfg.paypalClientId, cfg.paypalSecret);
      out.shopify = await shopify.ping(cfg.shopDomain, cfg.shopifyToken, cfg.shopifyApiVersion);
      json(res, 200, { ok: true, tests: out });
      return true;
    }

    // PLAN (Dry-Run) — beschafft Daten, baut Plan, speichert ihn (ohne Secrets)
    if (method === 'POST' && pathname === '/api/v1/plan') {
      try {
        const data = await gather(cfg);
        const plan = planFrom(data, cfg);
        try { app.writeJson(PLAN_FILE, plan, 0o600); } catch (e) {}
        json(res, 200, { ok: true, dryRun: true, plan });
      } catch (e) { json(res, 502, { ok: false, message: String((e && e.message) || e) }); }
      return true;
    }

    // PUSH (PRODUKTIV) — nur mit confirm:true. Optional items:[shopifyOrderId,...] als Teilmenge.
    if (method === 'POST' && pathname === '/api/v1/push') {
      const body = await readBody(req) || {};
      if (body.confirm !== true) { json(res, 400, { ok: false, message: 'Bestätigung fehlt. Sende confirm:true nach Prüfung des Plans.' }); return true; }
      try {
        const data = await gather(cfg);
        const plan = planFrom(data, cfg);
        let items = plan.toPush;
        if (Array.isArray(body.items) && body.items.length) {
          const set = new Set(body.items.map(String));
          items = items.filter(it => set.has(String(it.shopifyOrderId)));
        }
        if (!items.length) { json(res, 200, { ok: true, pushed: 0, failed: 0, results: [], note: 'Nichts zu übertragen.' }); return true; }

        let record;
        if (data.source === 'demo') {
          // Demo: KEIN Netzwerk. Übertragung wird simuliert.
          record = { at: app.nowIso(), source: 'demo', pushed: items.length, failed: 0,
            results: items.map(it => ({ ref: it.ref, paypalTransactionId: it.paypalTransactionId, trackingNumber: it.trackingNumber, carrier: it.carrier, status: 'SIMULIERT (Demo)' })) };
        } else {
          // Live: echter PayPal-Push.
          const token = await paypal.getToken(cfg.paypalEnv, cfg.paypalClientId, cfg.paypalSecret);
          const batch = toPaypalBatch(items);
          const r = await paypal.addTracking(cfg.paypalEnv, token, batch);
          record = { at: app.nowIso(), source: 'live', pushed: r.ok ? items.length : 0, failed: r.ok ? 0 : items.length,
            httpStatus: r.status, results: items.map(it => ({ ref: it.ref, paypalTransactionId: it.paypalTransactionId, trackingNumber: it.trackingNumber, carrier: it.carrier })), paypalResponse: r.result };
        }
        try { app.writeJson(PUSH_FILE, record, 0o600); } catch (e) {}
        json(res, 200, Object.assign({ ok: record.failed === 0 }, record));
      } catch (e) { json(res, 502, { ok: false, message: String((e && e.message) || e) }); }
      return true;
    }

    return false;
  }
};

if (require.main === module) app.serve(APP_DEF);
module.exports = { APP_DEF, planFrom, gather };
