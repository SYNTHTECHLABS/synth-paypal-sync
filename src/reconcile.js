'use strict';
/*
 * reconcile.js — reine, abhängigkeitsfreie Abgleich-Logik (Dry-Run).
 * Ordnet PayPal-Transaktionen Shopify-Bestellungen zu — über Referenz + Betrag.
 * KEINE externen Aufrufe, KEINE Netzwerk-/Schreibaktion. Nur Berechnung über übergebene Daten.
 */

const AMOUNT_TOLERANCE = 0.02; // EUR — kleine Rundungsdifferenzen gelten als Treffer

const clean = x => String(x == null ? '' : x).trim();

// Referenz normalisieren: "#BF 1001", "bf-1001", "BF1001" -> "#BF1001".
// Fallback: alphanumerische Grobnormalisierung, damit beliebige Referenzen vergleichbar sind.
function normRef(v) {
  const s = clean(v);
  if (!s) return '';
  const m = s.match(/\b(?:#\s*)?BF\s*[-_ ]?(\d{3,7})\b/i);
  if (m) return '#BF' + m[1];
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function parseAmount(x) {
  if (typeof x === 'number' && Number.isFinite(x)) return Math.abs(x);
  let s = clean(x).replace(/[€$\s]/g, '').replace(/[^0-9.,-]/g, '');
  if (!s) return null;
  if (s.includes(',') && s.includes('.')) {
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (s.includes(',')) {
    s = s.replace(',', '.');
  }
  const n = Number(s);
  return Number.isFinite(n) ? Math.abs(n) : null;
}

const round2 = n => Math.round((Number(n) || 0) * 100) / 100;

/*
 * reconcile(paypalTxns, shopifyOrders) -> {
 *   matched: [{ref, amount, currency, paypalTransactionId, shopifyOrderId}],
 *   unmatchedPaypal: [{...txn}],
 *   unmatchedShopify: [{...order}],
 *   discrepancies: [{ref, paypalAmount, shopifyAmount, diff, paypalTransactionId, shopifyOrderId}],
 *   summary: {matched, unmatchedPaypal, unmatchedShopify, discrepancies}
 * }
 */
function reconcile(paypalTxns, shopifyOrders) {
  const pp = Array.isArray(paypalTxns) ? paypalTxns : [];
  const sh = Array.isArray(shopifyOrders) ? shopifyOrders : [];

  // Shopify nach normalisierter Referenz indizieren (erste gewinnt bei Dubletten).
  const shopByRef = new Map();
  for (const o of sh) {
    const key = normRef(o.ref);
    if (key && !shopByRef.has(key)) shopByRef.set(key, o);
  }

  const matched = [];
  const discrepancies = [];
  const unmatchedPaypal = [];
  const consumedShopify = new Set();

  for (const t of pp) {
    const key = normRef(t.ref);
    const ppAmt = parseAmount(t.amount);
    if (!key) { unmatchedPaypal.push(t); continue; }
    const order = shopByRef.get(key);
    if (!order) { unmatchedPaypal.push(t); continue; }
    const shAmt = parseAmount(order.amount);
    const sameCurrency = clean(t.currency).toUpperCase() === clean(order.currency).toUpperCase() || !t.currency || !order.currency;
    const amountOk = ppAmt != null && shAmt != null && Math.abs(ppAmt - shAmt) <= AMOUNT_TOLERANCE;
    consumedShopify.add(order.orderId);
    if (sameCurrency && amountOk) {
      matched.push({ ref: t.ref, amount: round2(ppAmt), currency: clean(t.currency) || clean(order.currency),
        paypalTransactionId: t.transactionId, shopifyOrderId: order.orderId });
    } else {
      discrepancies.push({ ref: t.ref, paypalAmount: ppAmt == null ? null : round2(ppAmt),
        shopifyAmount: shAmt == null ? null : round2(shAmt),
        diff: (ppAmt != null && shAmt != null) ? round2(ppAmt - shAmt) : null,
        currencyPaypal: clean(t.currency), currencyShopify: clean(order.currency),
        paypalTransactionId: t.transactionId, shopifyOrderId: order.orderId });
    }
  }

  const unmatchedShopify = sh.filter(o => !consumedShopify.has(o.orderId));

  return {
    matched, unmatchedPaypal, unmatchedShopify, discrepancies,
    summary: {
      matched: matched.length,
      unmatchedPaypal: unmatchedPaypal.length,
      unmatchedShopify: unmatchedShopify.length,
      discrepancies: discrepancies.length
    }
  };
}

module.exports = { reconcile, normRef, parseAmount, AMOUNT_TOLERANCE };
