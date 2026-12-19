#!/usr/bin/env node
'use strict';
/*
 * SYNTH.PAYPAL SYNC — tracking sync Shopify -> PayPal.
 * Reads tracking numbers of shipped Shopify orders and adds them to the matching PayPal payment (PayPal "Add Tracking").
 *
 * FLOW (see src/tracksync.js): Shopify orders -> payment method -> PayPal reference from the payment receipt ->
 * PayPal confirms the payment -> skip what PayPal already has -> carrier from Shopify (or your choice) -> PLAN (dry run)
 * -> you confirm -> write to PayPal, one shipment at a time, read it back.
 * OPTIONAL (off by default): an automatic run every N minutes, either preview only or with automatic transfer (src/autosync.js).
 *
 * SECURITY:
 *  - Two data sources: DEMO (bundled synthetic data, NO network) and LIVE (your own keys).
 *  - Keys come ONLY from the local config.json (setup wizard), 0600, never in the repo.
 *  - The real write to PayPal runs ONLY with { confirm:true } via POST /api/v1/push, or in the optional automatic transfer mode
 *    that you have explicitly acknowledged (and that pauses itself after any problem).
 */
const path = require('path');
const kit = require('./synth-kit');
const paypal = require('./paypal');
const shopify = require('./shopify');
const demoPaypal = require('./demo-paypal');
const carriers = require('./carriers');
const auto = require('./autosync');
const { buildPlan, REASONS } = require('./tracksync');
const fs = require('fs');

const app = kit.create({ slug: 'paypal-sync', name: 'SYNTH.PAYPAL SYNC', version: '0.4.0', defaultPort: 4918, webDir: path.join(__dirname, '..', 'web') });

const DEMO_DIR = path.join(__dirname, '..', 'demo');
const PLAN_FILE = path.join(app.DATA_DIR, 'last-plan.json');
const PUSH_FILE = path.join(app.DATA_DIR, 'last-push.json');
const AUTO_LOG_FILE = path.join(app.DATA_DIR, 'auto-log.json');
const demoOrders = () => { try { return JSON.parse(fs.readFileSync(path.join(DEMO_DIR, 'shopify-orders.json'), 'utf8')); } catch (e) { return []; } };
let demoPp = null; // in-memory PayPal stand-in for demo mode (keeps trackers added during the session)

const hasShopifyKeys = c => !!(c.shopDomain && (c.shopifyAuth === 'legacy' ? c.shopifyToken : (c.shopifyClientId && c.shopifyClientSecret)));

// Non-secret view of the configuration (for the dashboard). Secrets are NEVER emitted.
function safeInfo(cfg) {
  cfg = cfg || {};
  const cs = carriers.settings(cfg);
  return {
    dataSource: cfg.dataSource || 'demo',
    paypalEnv: cfg.paypalEnv || 'sandbox',
    shopDomain: cfg.shopDomain || '',
    shopifyAuth: cfg.shopifyAuth === 'legacy' ? 'legacy' : 'client_credentials',
    shopifyApiVersion: cfg.shopifyApiVersion || shopify.DEFAULT_API_VERSION,
    carrierMode: cs.mode, defaultCarrier: cs.defaultCarrier, defaultCarrierName: cs.defaultName,
    lookbackDays: Number(cfg.lookbackDays || 60),
    hasPaypalKeys: !!(cfg.paypalClientId && cfg.paypalSecret),
    hasShopifyKeys: hasShopifyKeys(cfg),
    carriers: carriers.OPTIONS.map(o => ({ code: o[0], label: o[1] }))
  };
}

// Shopify orders + a PayPal client, depending on the data source.
async function gather(cfg) {
  if ((cfg && cfg.dataSource) === 'live') {
    const i = safeInfo(cfg);
    if (!i.hasPaypalKeys || !i.hasShopifyKeys) {
      throw new Error('Live mode is selected, but the ' + [!i.hasPaypalKeys && 'PayPal', !i.hasShopifyKeys && 'Shopify'].filter(Boolean).join(' and ') +
        ' credentials were not entered in the setup. To repeat the setup, stop the app, delete ' + app.CONFIG_FILE + ' and start it again. Or choose Demo mode in the setup to try it without any account.');
    }
    const since = new Date(Date.now() - Number(cfg.lookbackDays || 60) * 86400000).toISOString().slice(0, 10);
    const orders = await shopify.fetchOrders(cfg, since, 500);
    const pp = paypal.client({ env: cfg.paypalEnv, clientId: cfg.paypalClientId, secret: cfg.paypalSecret });
    return { source: 'live', orders, pp };
  }
  if (!demoPp) demoPp = demoPaypal.create();
  return { source: 'demo', orders: demoOrders(), pp: paypal.client({ env: 'sandbox', clientId: 'demo', secret: 'demo', transport: demoPp.transport }) };
}

async function planFrom(data, cfg, overrides) {
  const plan = await buildPlan(data.orders, cfg, data.pp, overrides);
  plan.source = data.source;
  plan.generatedAt = app.nowIso();
  plan.reasons = REASONS;
  return plan;
}

const wait = ms => new Promise(r => setTimeout(r, ms));


// One run at a time: manual transfers and the automatic run never overlap.
let busy = false;
async function exclusive(fn) {
  if (busy) { const e = new Error('Another run is in progress. Try again in a moment.'); e.busy = true; throw e; }
  busy = true;
  try { return await fn(); } finally { busy = false; }
}

// Writes the given plan items to PayPal: one at a time, each read back, stops at the first problem. Stores the record.
async function transfer(data, items) {
  const results = []; let pushed = 0, failed = 0;
  for (const it of items) {
    const base = { id: it.id, ref: it.ref, trackingNumber: it.trackingNumber, carrier: it.carrier, carrierName: it.carrierName };
    let r;
    try { r = await data.pp.send(it); } catch (e) { r = { ok: false, message: e.message }; }
    if (!r.ok) { failed++; results.push(Object.assign(base, { status: 'FAILED', message: 'PayPal HTTP ' + (r.status || '?') + (r.message ? ': ' + r.message : '') })); break; }
    let confirmed = false;
    for (let i = 0; i < 3 && !confirmed; i++) {
      if (i) await wait(data.source === 'demo' ? 5 : 1200);
      try { const c = await data.pp.inspect(it, it.trackingNumber); if (!c.ok) break; confirmed = c.present; } catch (e) { break; }
    }
    if (confirmed) { pushed++; results.push(Object.assign(base, { status: data.source === 'demo' ? 'SIMULATED (demo), read back ok' : 'CONFIRMED (read back from PayPal)' })); }
    else { failed++; results.push(Object.assign(base, { status: 'UNCONFIRMED', message: 'PayPal accepted the request but the read-back did not show it yet. Check at PayPal before retrying.' })); break; }
    if (data.source === 'live') await wait(300);
  }
  const record = { at: app.nowIso(), source: data.source, pushed, failed, results };
  try { app.writeJson(PUSH_FILE, record, 0o600); } catch (e) {}
  return record;
}

// ---- Automatic run (optional, off by default) ----
const FAST = process.env.SYNTH_PAYPAL_SYNC_AUTO_FAST === '1'; // tests only: seconds instead of minutes of waiting
const autoState = { running: false, nextRunAt: 0, lastRun: null, timer: null };

function pauseAuto(reason) {
  const cfg = app.loadConfig() || {};
  cfg.autoSync = Object.assign({}, cfg.autoSync, { pausedReason: reason, pausedAt: app.nowIso() });
  app.saveConfig(cfg);
}

async function autoRun(trigger) {
  const cfg = app.loadConfig() || {};
  const s = auto.settings(cfg);
  if (s.mode === 'off') return { skipped: 'off' };
  if (s.pausedReason) return { skipped: 'paused' };
  const entry = { at: app.nowIso(), trigger: trigger || 'timer', mode: s.mode };
  try {
    await exclusive(async () => {
      autoState.running = true;
      const data = await gather(cfg);
      entry.source = data.source;
      const plan = await planFrom(data, cfg);
      try { app.writeJson(PLAN_FILE, plan, 0o600); } catch (e) {}
      entry.toPush = plan.summary.toPush; entry.skipped = plan.summary.skipped; entry.orders = plan.summary.orders;
      if (s.mode === 'transfer' && plan.toPush.length) {
        if (data.source === 'live' && !s.acknowledged) throw new Error('Automatic transfer is not acknowledged. Save the setting again with the acknowledgement.');
        const ready = plan.toPush.filter(it => !(it.carrier === 'OTHER' && !it.carrierName));
        entry.held = plan.toPush.length - ready.length; // carrier OTHER without a name: left for you, never guessed
        if (ready.length) {
          const rec = await transfer(data, ready);
          entry.pushed = rec.pushed; entry.failed = rec.failed;
          const done = new Set(rec.results.filter(x => x.status !== 'FAILED' && x.status !== 'UNCONFIRMED').map(x => x.id));
          plan.toPush = plan.toPush.filter(it => !done.has(it.id)); plan.summary.toPush = plan.toPush.length; // the stored preview shows what is left
          try { app.writeJson(PLAN_FILE, plan, 0o600); } catch (e) {}
          if (rec.failed) {
            const bad = rec.results.find(x => x.status === 'FAILED' || x.status === 'UNCONFIRMED') || {};
            entry.error = (bad.ref || '?') + ': ' + (bad.status || 'failed') + (bad.message ? ' — ' + bad.message : '');
            pauseAuto('A transfer was not confirmed (' + entry.error + '). Check PayPal, then resume.');
          }
        }
      }
    });
  } catch (e) {
    entry.error = String((e && e.message) || e);
    if (e && e.busy) entry.skippedBusy = true;
  } finally { autoState.running = false; }
  entry.ok = !entry.error;
  autoState.lastRun = entry;
  if (!entry.skippedBusy) { try { app.writeJson(AUTO_LOG_FILE, auto.trim(app.readJson(AUTO_LOG_FILE, []), entry), 0o600); } catch (e) {} }
  return entry;
}

function scheduleNext(delayMs) {
  const cfg = app.loadConfig() || {}, s = auto.settings(cfg);
  autoState.nextRunAt = (s.mode === 'off' || s.pausedReason) ? 0 : Date.now() + (delayMs == null ? s.intervalMinutes * 60000 : delayMs);
}

// Wakes up every 20 s; runs when the time has come. Reads the settings fresh each time.
function startAuto(tickMs) {
  scheduleNext(FAST ? 1000 : 60000); // first run one minute after start
  autoState.timer = setInterval(async () => {
    const s = auto.settings(app.loadConfig() || {});
    if (s.mode === 'off' || s.pausedReason) { autoState.nextRunAt = 0; return; }
    if (!autoState.nextRunAt) scheduleNext();
    if (Date.now() < autoState.nextRunAt || autoState.running) return;
    scheduleNext(); await autoRun('timer');
  }, tickMs || (FAST ? 400 : 20000));
  if (autoState.timer.unref) autoState.timer.unref();
}

function autoView(cfg) {
  const s = auto.settings(cfg || app.loadConfig() || {});
  return { settings: s, intervals: auto.INTERVALS, running: autoState.running, nextRunAt: autoState.nextRunAt ? new Date(autoState.nextRunAt).toISOString() : '', lastRun: autoState.lastRun, log: app.readJson(AUTO_LOG_FILE, []).slice(-8).reverse() };
}

const APP_DEF = {
  onSetup(body) {
    const b = body || {};
    const src = (b.dataSource === 'live') ? 'live' : 'demo';
    const out = {
      dataSource: src,
      paypalEnv: (b.paypalEnv === 'live') ? 'live' : 'sandbox',
      carrierMode: b.carrierMode === 'fixed' ? 'fixed' : 'auto',
      defaultCarrier: carriers.ALLOWED.has(String(b.defaultCarrier)) ? b.defaultCarrier : 'OTHER',
      defaultCarrierName: String(b.defaultCarrierName || '').trim().slice(0, 60),
      lookbackDays: Math.min(365, Math.max(1, Number(b.lookbackDays) || 60)),
      shopifyApiVersion: String(b.shopifyApiVersion || shopify.DEFAULT_API_VERSION)
    };
    // Store keys only in live mode (local, 0600).
    if (src === 'live') {
      out.paypalClientId = String(b.paypalClientId || '').trim();
      out.paypalSecret = String(b.paypalSecret || '').trim();
      out.shopDomain = shopify.normShop(b.shopDomain || '');
      out.shopifyAuth = b.shopifyAuth === 'legacy' ? 'legacy' : 'client_credentials';
      out.shopifyClientId = String(b.shopifyClientId || '').trim();
      out.shopifyClientSecret = String(b.shopifyClientSecret || '').trim();
      out.shopifyToken = String(b.shopifyToken || '').trim();
    }
    return out;
  },

  // Connection test during setup (stores nothing).
  async onSetupTest(body) {
    const b = body || {};
    const target = b.target || 'both';
    const res = {};
    if (target === 'paypal' || target === 'both') res.paypal = await paypal.client({ env: b.paypalEnv, clientId: b.paypalClientId, secret: b.paypalSecret }).ping();
    if (target === 'shopify' || target === 'both') res.shopify = await shopify.ping(b);
    return { tests: res };
  },

  async status() {
    const cfg = app.loadConfig() || {};
    const lastPlan = app.readJson(PLAN_FILE, null);
    const lastPush = app.readJson(PUSH_FILE, null);
    return {
      mode: 'dry-run-first',
      info: safeInfo(cfg),
      lastPlan: lastPlan ? { generatedAt: lastPlan.generatedAt, source: lastPlan.source, summary: lastPlan.summary } : null,
      lastPush: lastPush ? { at: lastPush.at, source: lastPush.source, pushed: lastPush.pushed, failed: lastPush.failed } : null,
      auto: autoView(cfg)
    };
  },

  async routes(ctx) {
    const { res, method, pathname, json, readBody, req, config } = ctx;
    const cfg = config || app.loadConfig() || {};

    if (method === 'GET' && pathname === '/api/v1/last-plan') { const lp = app.readJson(PLAN_FILE, null); json(res, 200, { ok: !!lp, plan: lp }); return true; }
    if (method === 'GET' && pathname === '/api/v1/config-info') { json(res, 200, { ok: true, info: safeInfo(cfg) }); return true; }

    // Connection test with STORED keys (token-gated)
    if (method === 'POST' && pathname === '/api/v1/test-connection') {
      const out = {};
      out.paypal = await paypal.client({ env: cfg.paypalEnv, clientId: cfg.paypalClientId, secret: cfg.paypalSecret }).ping();
      out.shopify = await shopify.ping(cfg);
      json(res, 200, { ok: true, tests: out });
      return true;
    }

    // Carrier behaviour: "auto" (from Shopify) or "fixed" (always the default), plus the default carrier
    if (method === 'POST' && pathname === '/api/v1/carrier-settings') {
      const b = await readBody(req) || {};
      const next = Object.assign({}, cfg);
      if (b.carrierMode !== undefined) next.carrierMode = b.carrierMode === 'fixed' ? 'fixed' : 'auto';
      if (b.defaultCarrier !== undefined) {
        if (!carriers.ALLOWED.has(String(b.defaultCarrier))) { json(res, 400, { ok: false, message: 'Unknown carrier code' }); return true; }
        next.defaultCarrier = b.defaultCarrier;
      }
      if (b.defaultCarrierName !== undefined) next.defaultCarrierName = String(b.defaultCarrierName).trim().slice(0, 60);
      if (next.defaultCarrier === 'OTHER' && next.carrierMode === 'fixed' && !String(next.defaultCarrierName || '').trim()) { json(res, 400, { ok: false, message: 'OTHER needs a carrier name' }); return true; }
      app.saveConfig(next);
      json(res, 200, { ok: true, info: safeInfo(next) });
      return true;
    }

    // PLAN (dry run) — gathers data, builds the plan, stores it (without secrets)
    if (method === 'POST' && pathname === '/api/v1/plan') {
      try {
        const data = await gather(cfg);
        const plan = await planFrom(data, cfg);
        try { app.writeJson(PLAN_FILE, plan, 0o600); } catch (e) {}
        json(res, 200, { ok: true, dryRun: true, plan });
      } catch (e) { json(res, 502, { ok: false, message: String((e && e.message) || e) }); }
      return true;
    }

    // PUSH (LIVE) — only with confirm:true. Optional items:[id,...] as a subset, carriers:{id:code} per-shipment choices.
    if (method === 'POST' && pathname === '/api/v1/push') {
      const body = await readBody(req) || {};
      if (body.confirm !== true) { json(res, 400, { ok: false, message: 'Confirmation missing. Send confirm:true after reviewing the plan.' }); return true; }
      try {
        const overrides = {};
        for (const [k, v] of Object.entries(body.carriers || {})) if (carriers.ALLOWED.has(String(v))) overrides[k] = String(v);
        const out = await exclusive(async () => {
          const data = await gather(cfg);
          const plan = await planFrom(data, cfg, overrides); // re-checked right now, never trusts an old plan
          let items = plan.toPush;
          if (Array.isArray(body.items) && body.items.length) { const set = new Set(body.items.map(String)); items = items.filter(it => set.has(String(it.id))); }
          if (!items.length) return { code: 200, body: { ok: true, pushed: 0, failed: 0, results: [], note: 'Nothing to transfer.' } };
          for (const it of items) if (it.carrier === 'OTHER' && !it.carrierName) return { code: 400, body: { ok: false, message: 'Carrier OTHER needs a name for ' + it.ref + '. Choose a carrier or set a default name.' } };
          const record = await transfer(data, items);
          return { code: 200, body: Object.assign({ ok: record.failed === 0 }, record) };
        });
        json(res, out.code, out.body);
      } catch (e) { json(res, e && e.busy ? 409 : 502, { ok: false, message: String((e && e.message) || e) }); }
      return true;
    }

    // AUTO-SYNC (optional) — settings, status, run now
    if (method === 'GET' && pathname === '/api/v1/autosync') { json(res, 200, Object.assign({ ok: true }, autoView(cfg))); return true; }
    if (method === 'POST' && pathname === '/api/v1/autosync') {
      const b = await readBody(req) || {};
      const r = auto.change(cfg, b);
      if (!r.ok) { json(res, 400, r); return true; }
      const next = Object.assign({}, cfg, { autoSync: r.next });
      app.saveConfig(next);
      scheduleNext(r.next.mode === 'off' ? 0 : (FAST ? 1000 : 15000)); // first run shortly after saving, so you see it working
      json(res, 200, Object.assign({ ok: true }, autoView(next)));
      return true;
    }
    if (method === 'POST' && pathname === '/api/v1/autosync/run') {
      const s = auto.settings(cfg);
      if (s.mode === 'off') { json(res, 400, { ok: false, message: 'Auto-sync is off. Choose a mode first.' }); return true; }
      if (s.pausedReason) { json(res, 409, { ok: false, message: 'Auto-sync is paused: ' + s.pausedReason }); return true; }
      const entry = await autoRun('manual');
      scheduleNext();
      json(res, 200, { ok: true, entry, auto: autoView() });
      return true;
    }

    return false;
  }
};

if (require.main === module) { app.serve(APP_DEF); startAuto(); }
module.exports = { APP_DEF, planFrom, gather, autoRun, autoState, startAuto };
