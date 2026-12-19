'use strict';
/*
 * tracksync.js — builds the PLAN of the tracking sync (dry run, no writes).
 *
 * For every Shopify order:
 *   1. has it a shipment with a tracking number?            else skipped: no-tracking
 *   2. was it paid with PayPal (successful transaction)?    else skipped: not-paypal
 *   3. does the payment receipt carry a PayPal reference?   else skipped: no-paypal-payment | multiple-paypal-payments |
 *                                                                          no-paypal-id-in-receipt | amount-missing
 *   4. does PayPal confirm that payment (amount, currency)? else skipped: paypal-… (see REASONS)
 *   5. is the tracking number already at PayPal?            then skipped: already-tracked
 *   6. carrier: from Shopify (auto), fixed default, or your per-shipment choice.
 * Everything left is "to push". The push itself happens elsewhere, only after you confirm.
 */
const ev = require('./evidence');
const carriers = require('./carriers');

const REASONS = {
  'no-tracking': 'no tracking number yet (not shipped)',
  'not-paypal': 'not paid with PayPal',
  'no-paypal-payment': 'no successful PayPal payment in Shopify',
  'multiple-paypal-payments': 'several PayPal payments on one order (needs a manual look)',
  'no-paypal-id-in-receipt': 'Shopify receipt has no PayPal reference',
  'amount-missing': 'payment amount missing in Shopify',
  'paypal-amount-or-status-differs': 'PayPal does not confirm this payment (amount or status differs)',
  'paypal-order-id-not-found': 'PayPal returned no order for this capture',
  'paypal-check-failed': 'PayPal could not be checked',
  'already-tracked': 'tracking number already at PayPal'
};

/*
 * buildPlan(orders, cfg, pp, overrides) -> { toPush:[…], skipped:[…], summary }
 *   orders: Shopify GraphQL order nodes; pp: PayPal client (verify/inspect); overrides: { "<key>": "<PayPal carrier code>" }
 */
async function buildPlan(orders, cfg, pp, overrides) {
  const toPush = [], skipped = [], byReason = {};
  const skip = (o, reason, extra) => { skipped.push(Object.assign({ shopifyOrderId: o.legacyResourceId, ref: o.name, reason }, extra || {})); byReason[reason] = (byReason[reason] || 0) + 1; };
  const verifyCache = new Map();

  for (const o of (orders || [])) {
    const ships = ev.shipments(o);
    if (!ships.length) { skip(o, 'no-tracking'); continue; }
    const kind = ev.paymentKind(o);
    if (kind.kind !== 'PAYPAL') { skip(o, 'not-paypal', { detail: kind.label }); continue; }
    const e = ev.evidence(o);
    if (e.reason) { skip(o, e.reason); continue; }
    const key = [e.orderId, e.captureId, e.saleId, e.amount, e.currency].join('|');
    let v = verifyCache.get(key);
    try { if (!v) { v = await pp.verify(e); verifyCache.set(key, v); } }
    catch (err) { skip(o, 'paypal-check-failed', { detail: String(err.message).slice(0, 160) }); continue; }
    if (!v.ok) { skip(o, REASONS[v.reason] ? v.reason : (/differs/.test(v.reason) ? 'paypal-amount-or-status-differs' : 'paypal-check-failed'), { detail: v.reason }); continue; }
    const ref = { orderId: v.orderId || '', captureId: v.captureId || '', transactionId: v.transactionId || '' };

    for (const s of ships) {
      const id = o.legacyResourceId + ':' + s.trackingNumber;
      let seen;
      try { seen = await pp.inspect(ref, s.trackingNumber); }
      catch (err) { skip(o, 'paypal-check-failed', { detail: String(err.message).slice(0, 160) }); continue; }
      if (!seen.ok) { skip(o, 'paypal-check-failed', { detail: seen.message }); continue; }
      if (seen.present) { skip(o, 'already-tracked', { trackingNumber: s.trackingNumber }); continue; }
      const c = carriers.resolve(s, cfg, overrides && overrides[id]);
      toPush.push({
        id, shopifyOrderId: o.legacyResourceId, ref: o.name, trackingNumber: s.trackingNumber,
        carrier: c.code, carrierName: c.name, carrierSource: c.source, carrierRaw: s.carrierRaw,
        orderId: ref.orderId, captureId: ref.captureId, transactionId: ref.transactionId, paypalSource: v.source
      });
    }
  }
  return { toPush, skipped, summary: { orders: (orders || []).length, toPush: toPush.length, skipped: skipped.length, byReason } };
}

module.exports = { buildPlan, REASONS };
