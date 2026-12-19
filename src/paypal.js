'use strict';
/*
 * paypal.js — minimal PayPal REST client (dependency-free).
 * What the tracking sync needs: OAuth token, VERIFY a payment reference, check whether a tracker already exists,
 * ADD tracking, read it back. Credentials come ONLY from the local config.json.
 *
 * Reading is free of side effects. send() is a LIVE write; the server calls it only after you confirm the plan.
 * `transport` makes the client testable: demo mode plugs in an in-process fake (no network at all).
 */
const { request } = require('./httpc');
const { isId } = require('./evidence');

function base(env) {
  // Test/demo hook: point the client at a local mock (see tests/mock-apis.cjs). HTTPS only, environment only.
  const o = process.env.SYNTH_PAYPAL_SYNC_PAYPAL_BASE_URL;
  if (o && /^https:\/\/[^/]+$/.test(o)) return o;
  return String(env).toLowerCase() === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
}

function httpTransport(env) {
  return async (method, path, headers, body) => {
    const r = await request({ method, url: base(env) + path, headers, body });
    return { status: r.status, json: r.json };
  };
}

const same = (a, b) => a != null && b != null && Math.abs(Number(a) - Number(b)) < 0.011;
const cur = (a, b) => String(a || '').toUpperCase() === String(b || '').toUpperCase();

function client(opts) {
  const env = opts.env, transport = opts.transport || httpTransport(env);
  let token = null;

  async function auth() {
    if (token) return token;
    if (!opts.clientId || !opts.secret) throw new Error('PayPal credentials missing');
    const basic = Buffer.from(opts.clientId + ':' + opts.secret).toString('base64');
    const r = await transport('POST', '/v1/oauth2/token',
      { 'authorization': 'Basic ' + basic, 'content-type': 'application/x-www-form-urlencoded' }, 'grant_type=client_credentials');
    if (r.status === 200 && r.json && r.json.access_token) { token = r.json.access_token; return token; }
    const msg = (r.json && (r.json.error_description || r.json.error)) || ('HTTP ' + r.status);
    throw new Error('PayPal login failed: ' + msg);
  }
  async function call(method, path, body) {
    const t = await auth();
    return transport(method, path, { 'authorization': 'Bearer ' + t, 'accept': 'application/json', 'content-type': 'application/json' }, body);
  }

  const capturesOf = o => ((o && o.purchase_units) || []).flatMap(u => (u.payments && u.payments.captures) || []);

  // Confirm the reference from the Shopify receipt at PayPal: exists, completed, same amount and currency.
  // -> { ok:true, orderId?, captureId?, transactionId?, source } | { ok:false, reason }
  async function verify(ev) {
    const okCap = c => c && ['COMPLETED', 'PARTIALLY_REFUNDED'].includes(c.status) && same(c.amount && c.amount.value, ev.amount) && cur(c.amount && c.amount.currency_code, ev.currency);
    async function legacy() {
      const s = await call('GET', '/v1/payments/sale/' + encodeURIComponent(ev.saleId));
      if (s.status !== 200 || !s.json) return { ok: false, reason: 'paypal-sale-lookup-http-' + s.status };
      const a = s.json.amount || {};
      if (s.json.id !== ev.saleId || !['completed', 'partially_refunded'].includes(String(s.json.state).toLowerCase()) || !same(a.total, ev.amount) || !cur(a.currency, ev.currency))
        return { ok: false, reason: 'paypal-amount-or-status-differs' };
      return { ok: true, transactionId: ev.saleId, source: 'sale-v1' };
    }
    if (ev.orderId) {
      const r = await call('GET', '/v2/checkout/orders/' + encodeURIComponent(ev.orderId));
      if (r.status !== 200) return { ok: false, reason: 'paypal-order-lookup-http-' + r.status };
      const caps = capturesOf(r.json), pick = ev.captureId ? caps.filter(c => c.id === ev.captureId) : caps;
      if (pick.length !== 1 || !okCap(pick[0])) return { ok: false, reason: 'paypal-amount-or-status-differs' };
      return { ok: true, orderId: ev.orderId, captureId: pick[0].id, source: 'orders-v2' };
    }
    if (ev.captureId) {
      const r = await call('GET', '/v2/payments/captures/' + encodeURIComponent(ev.captureId));
      if (r.status === 404 && ev.saleId) return legacy();
      if (r.status !== 200 || !r.json) return { ok: false, reason: 'paypal-capture-lookup-http-' + r.status };
      if (r.json.id !== ev.captureId || !okCap(r.json)) return { ok: false, reason: 'paypal-amount-or-status-differs' };
      const oid = r.json.supplementary_data && r.json.supplementary_data.related_ids && r.json.supplementary_data.related_ids.order_id;
      if (!isId(oid)) return { ok: false, reason: 'paypal-order-id-not-found' };
      return { ok: true, orderId: oid, captureId: ev.captureId, source: 'capture-v2' };
    }
    return legacy();
  }

  // Is this tracking number already stored at PayPal? -> { ok, present } | { ok:false, message }
  async function inspect(ref, trackingNumber) {
    if (ref.orderId && ref.captureId) {
      const r = await call('GET', '/v2/checkout/orders/' + encodeURIComponent(ref.orderId));
      if (r.status !== 200) return { ok: false, message: 'PayPal order lookup HTTP ' + r.status };
      for (const u of ((r.json && r.json.purchase_units) || [])) {
        if (!((u.payments && u.payments.captures) || []).some(c => c.id === ref.captureId)) continue;
        if (((u.shipping && u.shipping.trackers) || []).some(t => String(t.tracking_number) === trackingNumber || String(t.id) === ref.captureId + '-' + trackingNumber)) return { ok: true, present: true };
      }
      return { ok: true, present: false };
    }
    const r = await call('GET', '/v1/shipping/trackers/' + encodeURIComponent(ref.transactionId + '-' + trackingNumber));
    if (r.status === 404) return { ok: true, present: false };
    if (r.status !== 200 || !r.json) return { ok: false, message: 'PayPal tracker lookup HTTP ' + r.status };
    return { ok: true, present: r.json.transaction_id === ref.transactionId && r.json.tracking_number === trackingNumber };
  }

  // LIVE write for one shipment. -> { ok, status, message }
  async function send(it) {
    if (it.orderId && it.captureId) {
      const body = { capture_id: it.captureId, tracking_number: it.trackingNumber, carrier: it.carrier, notify_payer: false };
      if (it.carrier === 'OTHER') body.carrier_name_other = it.carrierName || 'Carrier';
      const r = await call('POST', '/v2/checkout/orders/' + encodeURIComponent(it.orderId) + '/track', body);
      return { ok: r.status === 200 || r.status === 201, status: r.status, message: (r.json && r.json.message) || '' };
    }
    const t = { transaction_id: it.transactionId, tracking_number: it.trackingNumber, status: 'SHIPPED', carrier: it.carrier, notify_buyer: false };
    if (it.carrier === 'OTHER') t.carrier_name_other = it.carrierName || 'Carrier';
    const r = await call('POST', '/v1/shipping/trackers-batch', { trackers: [t] });
    const j = r.json || {};
    const confirmed = (j.tracker_identifiers || []).some(x => x.transaction_id === it.transactionId && x.tracking_number === it.trackingNumber);
    const err = (j.errors || [])[0];
    return { ok: r.status >= 200 && r.status < 300 && confirmed && !err, status: r.status, message: err ? JSON.stringify(err).slice(0, 200) : (j.message || '') };
  }

  async function ping() {
    try { await auth(); return { ok: true, message: 'PayPal connection ok (' + (String(env).toLowerCase() === 'live' ? 'Live' : 'Sandbox') + ').' }; }
    catch (e) { return { ok: false, message: e.message }; }
  }

  return { verify, inspect, send, ping };
}

module.exports = { base, client };
