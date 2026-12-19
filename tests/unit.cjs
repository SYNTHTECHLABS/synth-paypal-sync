'use strict';
// Fast checks of the pure parts: carrier recognition/resolution and payment-receipt evidence. No network, no files.
const assert = require('node:assert/strict');
const c = require('../src/carriers'), ev = require('../src/evidence'), au = require('../src/autosync');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('  ✓ ' + name); };

t('carrier recognition', () => {
  assert.equal(c.recognize('DHL'), 'DHL'); assert.equal(c.recognize('DHL Paket'), 'DE_DHL');
  assert.equal(c.recognize('DPD Germany'), 'DPD_DE'); assert.equal(c.recognize('DPD France'), 'DPD_FR'); assert.equal(c.recognize('dpd'), 'DPD');
  assert.equal(c.recognize('Colissimo'), 'FR_COLIS'); assert.equal(c.recognize('Mondial Relay'), 'FR_MONDIAL');
  assert.equal(c.recognize('La Poste'), 'LA_POSTE_SUIVI'); assert.equal(c.recognize('UPS'), 'UPS'); assert.equal(c.recognize('GLS'), 'GLS');
  assert.equal(c.recognize('Hermes'), ''); assert.equal(c.recognize(''), '');
});
t('auto mode: Shopify wins; unknown named carrier -> OTHER + name; nothing -> default', () => {
  const cfg = { carrierMode: 'auto', defaultCarrier: 'GLS' };
  assert.deepEqual(c.resolve({ carrierRaw: 'DPD Germany' }, cfg), { code: 'DPD_DE', name: '', source: 'Shopify' });
  assert.equal(c.resolve({ carrierRaw: 'Hermes' }, cfg).code, 'OTHER'); assert.equal(c.resolve({ carrierRaw: 'Hermes' }, cfg).name, 'Hermes');
  assert.equal(c.resolve({ carrierRaw: '' }, cfg).code, 'GLS');
});
t('fixed mode ignores Shopify; a per-shipment choice beats everything', () => {
  const cfg = { carrierMode: 'fixed', defaultCarrier: 'UPS' };
  assert.equal(c.resolve({ carrierRaw: 'DHL' }, cfg).code, 'UPS');
  assert.equal(c.resolve({ carrierRaw: 'DHL' }, cfg, 'GLS').code, 'GLS');
  assert.equal(c.resolve({ carrierRaw: 'DHL' }, cfg, 'NOT_A_CODE').code, 'UPS');
});
const tx = (receipt, over) => Object.assign({ kind: 'SALE', status: 'SUCCESS', gateway: 'paypal', receiptJson: JSON.stringify(receipt), amountSet: { presentmentMoney: { amount: '10.00', currencyCode: 'EUR' } } }, over || {});
t('evidence: explicit fields, v2 schema, legacy sale id', () => {
  assert.deepEqual(ev.evidence({ transactions: [tx({ paypal_order_id: 'AAAAAAAAAA1', paypal_capture_id: 'BBBBBBBBBB2' })] }), { orderId: 'AAAAAAAAAA1', captureId: 'BBBBBBBBBB2', saleId: '', amount: 10, currency: 'EUR' });
  assert.equal(ev.evidence({ transactions: [tx({ id: 'CCCCCCCCCC3', intent: 'CAPTURE', purchase_units: [{}], payment_source: { paypal: {} } })] }).orderId, 'CCCCCCCCCC3');
  assert.equal(ev.evidence({ transactions: [tx({ PaymentInfo: { TransactionID: 'DDDDDDDDDD4' } })] }).saleId, 'DDDDDDDDDD4');
});
t('evidence: never guesses', () => {
  assert.equal(ev.evidence({ transactions: [tx({})] }).reason, 'no-paypal-id-in-receipt');
  assert.equal(ev.evidence({ transactions: [] }).reason, 'no-paypal-payment');
  assert.equal(ev.evidence({ transactions: [tx({ paypal_order_id: 'AAAAAAAAAA1' }), tx({ paypal_order_id: 'AAAAAAAAAA9' })] }).reason, 'multiple-paypal-payments');
  assert.equal(ev.evidence({ transactions: [tx({ transaction_id: '1234567890123' })] }).reason, 'no-paypal-id-in-receipt'); // all-digit ids are Shopify-style, ignored
});
t('payment kind and shipments', () => {
  assert.equal(ev.paymentKind({ transactions: [tx({})] }).kind, 'PAYPAL');
  assert.equal(ev.paymentKind({ transactions: [{ kind: 'SALE', status: 'SUCCESS', gateway: 'shopify_payments', paymentDetails: { __typename: 'CardPaymentDetails', company: 'Visa' } }] }).kind, 'CARD');
  assert.equal(ev.paymentKind({ transactions: [] }).kind, 'UNKNOWN');
  assert.deepEqual(ev.shipments({ fulfillments: [{ status: 'CANCELLED', trackingInfo: [{ number: 'X1', company: 'DHL' }] }, { status: 'SUCCESS', trackingInfo: [{ number: 'T-1', company: 'DHL' }, { number: 'bad number!', company: '' }] }] }), [{ trackingNumber: 'T-1', carrierRaw: 'DHL' }]);
});
t('auto-sync settings: off by default, interval clamped', () => {
  assert.deepEqual(au.settings({}), { mode: 'off', intervalMinutes: 30, acknowledged: false, pausedReason: '', pausedAt: '' });
  assert.equal(au.settings({ autoSync: { mode: 'bogus', intervalMinutes: 1 } }).mode, 'off');
  assert.equal(au.settings({ autoSync: { mode: 'preview', intervalMinutes: 1 } }).intervalMinutes, 5);
  assert.equal(au.settings({ autoSync: { mode: 'preview', intervalMinutes: 99999 } }).intervalMinutes, 1440);
});
t('auto-sync change: transfer needs the acknowledgement, pause lifts on resume or mode change', () => {
  assert.equal(au.change({}, { mode: 'transfer' }).ok, false);
  const ok = au.change({}, { mode: 'transfer', acknowledge: true, intervalMinutes: 15 });
  assert.equal(ok.ok, true); assert.equal(ok.next.acknowledged, true); assert.equal(ok.next.intervalMinutes, 15);
  const paused = { autoSync: { mode: 'transfer', intervalMinutes: 15, acknowledged: true, pausedReason: 'x' } };
  assert.equal(au.change(paused, { intervalMinutes: 30 }).next.pausedReason, 'x');       // just changing the interval does not resume
  assert.equal(au.change(paused, { resume: true }).next.pausedReason, '');
  assert.equal(au.change(paused, { mode: 'preview' }).next.pausedReason, '');
  assert.equal(au.change(paused, { mode: 'preview' }).next.acknowledged, false);           // leaving transfer mode withdraws the acknowledgement
  assert.equal(au.change({}, { mode: 'preview', intervalMinutes: 4 }).ok, false);
  assert.equal(au.change({}, { mode: 'nope' }).ok, false);
});
t('auto-sync log keeps the newest entries', () => {
  let log = []; for (let i = 0; i < 40; i++) log = au.trim(log, { i });
  assert.equal(log.length, au.LOG_KEEP); assert.equal(log[log.length - 1].i, 39);
});
console.log('unit tests passed: ' + n);
