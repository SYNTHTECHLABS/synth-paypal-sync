'use strict';
/*
 * shopify.js — minimaler Shopify-Admin-Client (abhängigkeitsfrei).
 * Holt erfüllte Bestellungen samt Tracking-Nummern. Nur Lesezugriff.
 * Zugangsdaten (Shop-Domain + Admin-API-Token) kommen NUR aus der lokalen config.json.
 */
const { request } = require('./httpc');

function normShop(shop) {
  let s = String(shop || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (s && !s.includes('.')) s += '.myshopify.com';
  return s;
}

// Verbindungstest (GET shop.json; liest nur den Shop-Namen)
async function ping(shop, token, apiVersion) {
  const host = normShop(shop);
  if (!host || !token) return { ok: false, message: 'Shop-Domain oder Token fehlt' };
  const ver = apiVersion || '2024-10';
  try {
    const r = await request({
      method: 'GET',
      url: 'https://' + host + '/admin/api/' + ver + '/shop.json',
      headers: { 'x-shopify-access-token': token, 'accept': 'application/json' }
    });
    if (r.status === 200 && r.json && r.json.shop) return { ok: true, message: 'Shopify-Verbindung ok: ' + (r.json.shop.name || host) };
    if (r.status === 401 || r.status === 403) return { ok: false, message: 'Shopify lehnt Token ab (401/403). Scopes/Token prüfen.' };
    return { ok: false, message: 'Shopify-Antwort HTTP ' + r.status };
  } catch (e) { return { ok: false, message: e.message }; }
}

// Erfüllte Bestellungen mit Tracking holen -> [{ orderId, ref, amount, currency, date, trackingNumber, carrier, fulfillmentStatus }]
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
    url: 'https://' + host + '/admin/api/' + ver + '/orders.json?' + qs,
    headers: { 'x-shopify-access-token': token, 'accept': 'application/json' }
  });
  if (r.status !== 200 || !r.json) {
    const msg = (r.json && r.json.errors) ? JSON.stringify(r.json.errors) : ('HTTP ' + r.status);
    throw new Error('Shopify-Bestellabruf fehlgeschlagen: ' + msg);
  }
  const out = [];
  for (const o of (r.json.orders || [])) {
    // Neueste Sendung mit Tracking nehmen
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
