'use strict';
/*
 * evidence.js — pure functions: Shopify order -> "can this shipment go to PayPal, and with which PayPal reference?"
 *
 * Shopify stores, per order, the transactions of the payment. For a PayPal payment the gateway receipt can contain the
 * PayPal order / capture / sale ID. We only ever USE such an ID as a lead: the PayPal API must confirm it (amount, currency,
 * status) before anything is written. Shopify's own IDs are never treated as PayPal IDs.
 * No network access in this file.
 */
const clean = x => String(x == null ? '' : x).trim();
const isId = x => /^[A-Z0-9]{10,50}$/i.test(clean(x));

function amount(x) { const n = Number(clean(x).replace(',', '.')); return Number.isFinite(n) ? Math.abs(n) : null; }

const isPaypalTx = t => (/paypal/i.test(t.gateway || '') || (t.paymentDetails && t.paymentDetails.__typename === 'PaypalWalletPaymentDetails'));
const isPaid = t => String(t.status).toUpperCase() === 'SUCCESS' && ['SALE', 'CAPTURE'].includes(String(t.kind).toUpperCase());

function payPalTransactions(order) { return (order.transactions || []).filter(t => isPaypalTx(t) && isPaid(t)); }

// 'PAYPAL' | 'CARD' | 'OTHER' | 'UNKNOWN' (UNKNOWN = Shopify reports no successful payment)
function paymentKind(order) {
  const paid = (order.transactions || []).filter(isPaid);
  if (paid.some(isPaypalTx)) return { kind: 'PAYPAL', label: 'PayPal' };
  const card = paid.find(t => t.paymentDetails && t.paymentDetails.__typename === 'CardPaymentDetails');
  if (card) return { kind: 'CARD', label: clean(card.paymentDetails.company || card.paymentDetails.paymentMethodName) || 'Card' };
  if (paid.length) return { kind: 'OTHER', label: clean(paid[0].formattedGateway || paid[0].gateway) || 'Other payment' };
  return { kind: 'UNKNOWN', label: 'No successful payment' };
}

// Look for explicitly named PayPal ID fields anywhere in the (undocumented) receipt JSON.
function parseReceipt(raw) {
  let data = raw;
  if (typeof data === 'string') { try { data = JSON.parse(data); } catch (e) { return null; } }
  if (!data || typeof data !== 'object') return null;
  const found = {};
  const walk = (o, depth) => {
    if (depth > 5 || !o || typeof o !== 'object') return;
    for (const [key, value] of Object.entries(o)) {
      const k = key.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (typeof value === 'string') {
        const id = value.trim().toUpperCase();
        if (!isId(id) || /^\d+$/.test(id)) continue;
        if (['paypalcaptureid', 'captureid'].includes(k)) found.captureId = found.captureId || id;
        if (['paypalorderid', 'paypalcheckoutorderid'].includes(k)) found.orderId = found.orderId || id;
        if (['paypaltransactionid', 'transactionid'].includes(k)) found.transactionId = found.transactionId || id;
      } else if (typeof value === 'object') walk(value, depth + 1);
    }
  };
  walk(data, 0);
  return (found.captureId || found.orderId || found.transactionId) ? found : null;
}

// Receipt in the PayPal "Orders v2" shape: the root id is the PayPal order id.
function v2OrderId(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return '';
  const id = clean(raw.id).toUpperCase();
  if (!isId(id) || !['CAPTURE', 'AUTHORIZE'].includes(clean(raw.intent).toUpperCase())) return '';
  if (!Array.isArray(raw.purchase_units) || !raw.purchase_units.length || !(raw.payment_source && raw.payment_source.paypal)) return '';
  return id;
}

/*
 * evidence(order) -> { reason } | { orderId, captureId, saleId, amount, currency }
 * reason: no-paypal-payment | multiple-paypal-payments | no-paypal-id-in-receipt | amount-missing
 */
function evidence(order) {
  const ts = payPalTransactions(order);
  if (ts.length !== 1) return { reason: ts.length ? 'multiple-paypal-payments' : 'no-paypal-payment' };
  const t = ts[0];
  let raw = t.receiptJson;
  if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch (e) { raw = null; } }
  const named = parseReceipt(raw);
  const legacy = raw && typeof raw === 'object'
    ? clean(raw.paypal_transaction_id || raw.transaction_id || (raw.PaymentInfo && raw.PaymentInfo.TransactionID) || (raw.payment_info && raw.payment_info.transaction_id)).toUpperCase() : '';
  const orderId = (named && named.orderId) || v2OrderId(raw);
  const captureId = (named && named.captureId) || '';
  const saleId = (isId(legacy) && !/^\d+$/.test(legacy)) ? legacy : ((named && named.transactionId) || ''); // all-digit ids look like Shopify's own, not PayPal's
  if (!orderId && !captureId && !saleId) return { reason: 'no-paypal-id-in-receipt' };
  const a = t.amountSet && t.amountSet.presentmentMoney;
  if (!a || a.amount == null || !a.currencyCode) return { reason: 'amount-missing' };
  return { orderId, captureId, saleId, amount: amount(a.amount), currency: clean(a.currencyCode).toUpperCase() };
}

// Shopify fulfillments -> flat list of shipments with a tracking number (cancelled fulfillments ignored)
function shipments(order) {
  const out = [];
  for (const f of (order.fulfillments || [])) {
    if (/CANCEL/i.test(f.status || '')) continue;
    for (const tr of (f.trackingInfo || [])) {
      const number = clean(tr.number);
      if (!number || number.length > 64 || !/^[a-z0-9_-]+$/i.test(number)) continue;
      out.push({ trackingNumber: number, carrierRaw: clean(tr.company) });
    }
  }
  return out;
}

module.exports = { isId, payPalTransactions, paymentKind, parseReceipt, evidence, shipments };
