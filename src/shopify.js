'use strict';
/*
 * shopify.js — minimal Shopify Admin client (dependency-free).
 * Fetches fulfilled orders including tracking numbers. Read-only.
 * Credentials (shop domain + Admin API token) come ONLY from the local config.json.
 */
const { request } = require('./httpc');

// Test/demo hook: send all shop requests to a local mock (see tests/mock-apis.cjs). HTTPS only, environment only.
function origin(host) {
  const o = process.env.SYNTH_PAYPAL_SYNC_SHOPIFY_BASE_URL;
  return (o && /^https:\/\/[^/]+$/.test(o)) ? o : 'https://' + host;
}

function normShop(shop) {
  let s = String(shop || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (s && !s.includes('.')) s += '.myshopify.com';
  return s;
}

// Connection test (GET shop.json; only reads the shop name)
async function ping(shop, token, apiVersion) {
  const host = normShop(shop);
  if (!host || !token) return { ok: false, message: 'Shop domain or token missing' };
  const ver = apiVersion || '2024-10';
  try {
    const r = await request({
      method: 'GET',
      url: origin(host) + '/admin/api/' + ver + '/shop.json',
      headers: { 'x-shopify-access-token': token, 'accept': 'application/json' }
    });
    if (r.status === 200 && r.json && r.json.shop) return { ok: true, message: 'Shopify connection ok: ' + (r.json.shop.name || host) };
    if (r.status === 401 || r.status === 403) return { ok: false, message: 'Shopify rejects the token (401/403). Check scopes/token.' };
    return { ok: false, message: 'Shopify response HTTP ' + r.status };
  } catch (e) { return { ok: false, message: e.message }; }
}

// Fetch fulfilled orders with tracking -> [{ orderId, ref, amount, currency, date, trackingNumber, carrier, fulfillmentStatus }]
async function fetchFulfilledOrders(shop, token, apiVersion, opts) {
  const host = normShop(shop);
  const ver = apiVersion || '2024-10';
  const limit = (opts && opts.limit) || 100;
  const qs = new URLSearchParams({
    status: 'any', fulfillment_status: 'shipped', limit: String(limit),
    fields: 'id,name,total_price,currency,created_at,fulfillment_status,fulfillments'
  }).toString();
  const r = await request({
    method: 'GET',
    url: origin(host) + '/admin/api/' + ver + '/orders.json?' + qs,
    headers: { 'x-shopify-access-token': token, 'accept': 'application/json' }
  });
  if (r.status !== 200 || !r.json) {
    const msg = (r.json && r.json.errors) ? JSON.stringify(r.json.errors) : ('HTTP ' + r.status);
    throw new Error('Shopify order fetch failed: ' + msg);
  }
  const out = [];
  for (const o of (r.json.orders || [])) {
    // Take the most recent shipment with tracking
    let trackingNumber = '', carrier = '';
    for (const f of (o.fulfillments || [])) {
      if (f.tracking_number) { trackingNumber = f.tracking_number; carrier = f.tracking_company || ''; }
    }
    out.push({
      orderId: String(o.id),
      ref: o.name || '',
      amount: o.total_price != null ? Math.abs(Number(o.total_price)) : null,
      currency: o.currency || '',
      date: o.created_at || '',
      fulfillmentStatus: o.fulfillment_status || '',
      trackingNumber,
      carrier
    });
  }
  return out;
}

module.exports = { normShop, ping, fetchFulfilledOrders };
