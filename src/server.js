#!/usr/bin/env node
'use strict';
/*
 * SYNTH.PAYPAL SYNC — tracking sync Shopify -> PayPal (blueprint).
 * Reads tracking numbers from fulfilled Shopify orders and writes them to the
 * matching PayPal transaction (PayPal "Add Tracking" / trackers-batch).
 *
 * SECURITY / FLOW:
 *  - Two data sources: DEMO (bundled synthetic data, NO network) and LIVE (your own keys).
 *  - Keys come ONLY from the local config.json (setup wizard), 0600, never in the repo.
 *  - Always PLAN first (dry run). The real push to PayPal is a LIVE action and
 *    runs ONLY with { confirm:true } via POST /api/v1/push.
 */
const fs = require('fs');
const path = require('path');
const kit = require('./synth-kit');
const paypal = require('./paypal');
const shopify = require('./shopify');
const { buildPlan, toPaypalBatch, CARRIERS } = require('./tracksync');

const app = kit.create({ slug: 'paypal-sync', name: 'SYNTH.PAYPAL SYNC', version: '0.2.1', defaultPort: 4918, webDir: path.join(__dirname, '..', 'web') });

const DEMO_DIR = path.join(__dirname, '..', 'demo');
const PLAN_FILE = path.join(app.DATA_DIR, 'last-plan.json');
const PUSH_FILE = path.join(app.DATA_DIR, 'last-push.json');

function loadDemo(name, fb) { try { return JSON.parse(fs.readFileSync(path.join(DEMO_DIR, name), 'utf8')); } catch (e) { return fb; } }
function demoData() { return { paypal: loadDemo('paypal-transactions.json', []), shopify: loadDemo('shopify-orders.json', []) }; }

// Non-secret view of the configuration (for the dashboard). Secrets are NEVER emitted.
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

// Gather data depending on the source.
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
    // Store keys only in live mode (local, 0600). Don't overwrite-clear empty fields here: setup is first start.
    if (src === 'live') {
      out.paypalClientId = String(b.paypalClientId || '').trim();
      out.paypalSecret = String(b.paypalSecret || '').trim();
      out.shopDomain = shopify.normShop(b.shopDomain || '');
      out.shopifyToken = String(b.shopifyToken || '').trim();
    }
    return out;
  },

  // Connection test during setup (stores nothing).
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

    // Non-secret config info
    if (method === 'GET' && pathname === '/api/v1/config-info') { json(res, 200, { ok: true, info: safeInfo(cfg) }); return true; }

    // Raw demo data (only meaningful in demo mode)
    if (method === 'GET' && pathname === '/api/v1/orders') {
      if ((cfg.dataSource || 'demo') === 'live') { json(res, 200, { ok: true, source: 'live', hint: 'In live mode, fetch data via POST /api/v1/plan.' }); return true; }
      const d = demoData();
      json(res, 200, { ok: true, source: 'demo', paypal: d.paypal, shopify: d.shopify, counts: { paypal: d.paypal.length, shopify: d.shopify.length } });
      return true;
    }

    // Connection test with STORED keys (token-gated)
    if (method === 'POST' && pathname === '/api/v1/test-connection') {
      const out = {};
      out.paypal = await paypal.ping(cfg.paypalEnv, cfg.paypalClientId, cfg.paypalSecret);
      out.shopify = await shopify.ping(cfg.shopDomain, cfg.shopifyToken, cfg.shopifyApiVersion);
      json(res, 200, { ok: true, tests: out });
      return true;
    }

    // PLAN (dry run) — gathers data, builds the plan, stores it (without secrets)
    if (method === 'POST' && pathname === '/api/v1/plan') {
      try {
        const data = await gather(cfg);
        const plan = planFrom(data, cfg);
        try { app.writeJson(PLAN_FILE, plan, 0o600); } catch (e) {}
        json(res, 200, { ok: true, dryRun: true, plan });
      } catch (e) { json(res, 502, { ok: false, message: String((e && e.message) || e) }); }
      return true;
    }

    // PUSH (LIVE) — only with confirm:true. Optional items:[shopifyOrderId,...] as a subset.
    if (method === 'POST' && pathname === '/api/v1/push') {
      const body = await readBody(req) || {};
      if (body.confirm !== true) { json(res, 400, { ok: false, message: 'Confirmation missing. Send confirm:true after reviewing the plan.' }); return true; }
      try {
        const data = await gather(cfg);
        const plan = planFrom(data, cfg);
        let items = plan.toPush;
        if (Array.isArray(body.items) && body.items.length) {
          const set = new Set(body.items.map(String));
          items = items.filter(it => set.has(String(it.shopifyOrderId)));
        }
        if (!items.length) { json(res, 200, { ok: true, pushed: 0, failed: 0, results: [], note: 'Nothing to transfer.' }); return true; }

        let record;
        if (data.source === 'demo') {
          // Demo: NO network. The transfer is simulated.
          record = { at: app.nowIso(), source: 'demo', pushed: items.length, failed: 0,
            results: items.map(it => ({ ref: it.ref, paypalTransactionId: it.paypalTransactionId, trackingNumber: it.trackingNumber, carrier: it.carrier, status: 'SIMULATED (demo)' })) };
        } else {
          // Live: real PayPal push.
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
