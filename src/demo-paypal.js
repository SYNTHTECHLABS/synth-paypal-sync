'use strict';
/*
 * demo-paypal.js — a tiny in-process stand-in for the PayPal endpoints this tool uses, driven by demo/paypal.json.
 * Demo mode plugs it in as the transport (no network at all); tests/mock-apis.cjs serves the same logic over local HTTPS.
 * State (trackers added during the session) lives in memory only.
 */
const fs = require('fs'), path = require('path');
const FIX = path.join(__dirname, '..', 'demo', 'paypal.json');

function create() {
  const fx = JSON.parse(fs.readFileSync(FIX, 'utf8'));
  const batchTrackers = new Set(); // "<transaction_id>-<tracking_number>" added through trackers-batch
  const j = (status, json) => ({ status, json });
  const received = [];

  function handle(method, p, body) {
    let m;
    if (method === 'POST' && p === '/v1/oauth2/token') return j(200, { access_token: 'DEMO-ACCESS-TOKEN', token_type: 'Bearer', expires_in: 32000 });
    if (method === 'GET' && (m = p.match(/^\/v2\/checkout\/orders\/([A-Z0-9]+)$/i))) {
      const o = fx.orders[m[1]]; if (!o) return j(404, { name: 'RESOURCE_NOT_FOUND' });
      return j(200, { id: m[1], status: 'COMPLETED', purchase_units: [{ payments: { captures: o.captures }, shipping: { trackers: o.trackers } }] });
    }
    if (method === 'GET' && (m = p.match(/^\/v2\/payments\/captures\/([A-Z0-9]+)$/i))) {
      for (const [oid, o] of Object.entries(fx.orders)) { const c = o.captures.find(x => x.id === m[1]); if (c) return j(200, Object.assign({ supplementary_data: { related_ids: { order_id: oid } } }, c)); }
      return j(404, { name: 'RESOURCE_NOT_FOUND' });
    }
    if (method === 'GET' && (m = p.match(/^\/v1\/payments\/sale\/([A-Z0-9]+)$/i))) {
      const s = fx.sales[m[1]]; return s ? j(200, Object.assign({ id: m[1] }, s)) : j(404, { name: 'RESOURCE_NOT_FOUND' });
    }
    if (method === 'GET' && (m = p.match(/^\/v1\/shipping\/trackers\/([A-Z0-9]+)-(.+)$/i))) {
      return batchTrackers.has(m[1] + '-' + decodeURIComponent(m[2])) ? j(200, { transaction_id: m[1], tracking_number: decodeURIComponent(m[2]) }) : j(404, { name: 'RESOURCE_NOT_FOUND' });
    }
    if (method === 'POST' && (m = p.match(/^\/v2\/checkout\/orders\/([A-Z0-9]+)\/track$/i))) {
      const o = fx.orders[m[1]]; const b = body || {};
      if (!o || !o.captures.some(c => c.id === b.capture_id)) return j(404, { name: 'RESOURCE_NOT_FOUND' });
      if (o.trackers.some(t => t.tracking_number === b.tracking_number)) return j(422, { message: 'Tracker already exists' });
      o.trackers.push({ tracking_number: b.tracking_number, carrier: b.carrier }); received.push(b);
      return j(200, { id: m[1] });
    }
    if (method === 'POST' && p === '/v1/shipping/trackers-batch') {
      const ts = (body && body.trackers) || [];
      for (const t of ts) { batchTrackers.add(t.transaction_id + '-' + t.tracking_number); received.push(t); }
      return j(200, { tracker_identifiers: ts.map(t => ({ transaction_id: t.transaction_id, tracking_number: t.tracking_number })), errors: [] });
    }
    return j(404, { name: 'NOT_FOUND' });
  }
  const transport = async (method, p, headers, body) => handle(method, p, typeof body === 'string' ? body : body);
  return { handle, transport, received };
}

module.exports = { create };
