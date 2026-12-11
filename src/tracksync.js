'use strict';
/*
 * tracksync.js — reine, abhängigkeitsfreie Planung des Tracking-Syncs.
 * Baut aus (PayPal-Transaktionen + Shopify-Bestellungen mit Tracking) einen PLAN,
 * welche Tracking-Nummer an welche PayPal-Transaktion geschrieben würde.
 *
 * KEINE Netzwerk-/Schreibaktion. Reine Berechnung über übergebene Daten.
 * Der tatsächliche Push an PayPal passiert getrennt (src/paypal.js), nur nach Bestätigung.
 */
const { reconcile, normRef } = require('./reconcile');

const clean = x => String(x == null ? '' : x).trim();

// Erlaubte PayPal-Carrier-Kurzschlüssel (Auswahl). 'OTHER' braucht i.d.R. carrier_name_other.
const CARRIERS = ['DHL', 'DEUTSCHE_POST', 'DPD', 'GLS', 'HERMES', 'UPS', 'FEDEX', 'DHL_GLOBAL_MAIL', 'OTHER'];

function normCarrier(c, fallback) {
  const s = clean(c).toUpperCase().replace(/[^A-Z0-9_]/g, '_');
  if (CARRIERS.includes(s)) return s;
  const f = clean(fallback).toUpperCase().replace(/[^A-Z0-9_]/g, '_');
  return CARRIERS.includes(f) ? f : 'OTHER';
}

/*
 * buildPlan(paypalTxns, shopifyOrders, opts) -> {
 *   toPush: [{ shopifyOrderId, ref, paypalTransactionId, trackingNumber, carrier, status, amountWarning }],
 *   skipped: [{ shopifyOrderId, ref, reason }],   // reason: no-tracking | no-paypal-match | already-tracked
 *   summary: { toPush, skipped, byReason, matched, discrepancies }
 * }
 */
function buildPlan(paypalTxns, shopifyOrders, opts) {
  const o = opts || {};
  const defaultCarrier = o.defaultCarrier || 'OTHER';
  const orders = Array.isArray(shopifyOrders) ? shopifyOrders : [];

  // Referenz-Zuordnung über die bestehende Reconcile-Logik (matched + discrepancies sind beide ref-Treffer).
  const rec = reconcile(paypalTxns, orders);
  const ppByOrderId = new Map();
  for (const m of rec.matched) ppByOrderId.set(m.shopifyOrderId, { paypalTransactionId: m.paypalTransactionId, amountWarning: false });
  for (const d of rec.discrepancies) ppByOrderId.set(d.shopifyOrderId, { paypalTransactionId: d.paypalTransactionId, amountWarning: true });

  const toPush = [];
  const skipped = [];
  const byReason = { 'no-tracking': 0, 'no-paypal-match': 0, 'already-tracked': 0 };

  for (const ord of orders) {
    const ref = clean(ord.ref);
    const tracking = clean(ord.trackingNumber);
    const match = ppByOrderId.get(ord.orderId);

    if (!tracking) { skipped.push({ shopifyOrderId: ord.orderId, ref, reason: 'no-tracking' }); byReason['no-tracking']++; continue; }
    if (!match) { skipped.push({ shopifyOrderId: ord.orderId, ref, reason: 'no-paypal-match' }); byReason['no-paypal-match']++; continue; }
    if (ord.alreadyTracked) { skipped.push({ shopifyOrderId: ord.orderId, ref, reason: 'already-tracked' }); byReason['already-tracked']++; continue; }

    toPush.push({
      shopifyOrderId: ord.orderId,
      ref,
      paypalTransactionId: match.paypalTransactionId,
      trackingNumber: tracking,
      carrier: normCarrier(ord.carrier, defaultCarrier),
      status: 'SHIPPED',
      amountWarning: !!match.amountWarning
    });
  }

  return {
    toPush,
    skipped,
    summary: {
      toPush: toPush.length,
      skipped: skipped.length,
      byReason,
      matched: rec.summary.matched,
      discrepancies: rec.summary.discrepancies
    }
  };
}

// PayPal trackers-batch Payload aus Plan-Items bauen (reine Transformation, kein Netzwerk).
function toPaypalBatch(items) {
  return {
    trackers: (items || []).map(it => {
      const t = {
        transaction_id: it.paypalTransactionId,
        tracking_number: it.trackingNumber,
        status: it.status || 'SHIPPED',
        carrier: it.carrier
      };
      if (it.carrier === 'OTHER') t.carrier_name_other = clean(it.carrierNameOther) || 'Carrier';
      return t;
    })
  };
}

module.exports = { buildPlan, toPaypalBatch, normCarrier, CARRIERS };
