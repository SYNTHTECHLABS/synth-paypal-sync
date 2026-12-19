#!/usr/bin/env node
'use strict';
// Local HTTPS mock of the few PayPal and Shopify endpoints this tool uses. For screenshots, demos and tests only.
// Never contacts the real services. Serves the same sample orders as demo mode, in the real API shapes.
//   node tests/mock-apis.cjs [port] [certDir]      default port 4959, certDir ./.mock-certs
//   Point the app at it:  SYNTH_PAYPAL_SYNC_PAYPAL_BASE_URL=https://127.0.0.1:4959
//                         SYNTH_PAYPAL_SYNC_SHOPIFY_BASE_URL=https://127.0.0.1:4959
//                         NODE_EXTRA_CA_CERTS=<certDir>/cert.pem
const https = require('node:https'), fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process');
const port = Number(process.argv[2]) || 4959;
const certDir = path.resolve(process.argv[3] || path.join(__dirname, '..', '.mock-certs'));
const demo = f => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'demo', f), 'utf8'));

// Fake credentials (obviously not real). The mock accepts exactly these.
const CREDS = {
  paypalClientId: 'ADEMO-SYNTH-0000000000000000000000000000000000000000000000000000000000-SANDBOX',
  paypalSecret: 'EDEMO-SYNTH-0000000000000000000000000000000000000000000000000000000000-SECRET',
  shopDomain: 'demo-shop.myshopify.com',
  shopifyToken: 'shpat_demo0000000000000000000000000000'
};
if (require.main !== module) { module.exports = { CREDS }; return; }

fs.mkdirSync(certDir, { recursive: true, mode: 0o700 });
const key = path.join(certDir, 'key.pem'), crt = path.join(certDir, 'cert.pem');
if (!fs.existsSync(crt)) {
  cp.execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', crt, '-days', '30', '-subj', '/CN=localhost',
    '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1'], { stdio: 'ignore' });
}
const pushed = [];
const send = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
const body = req => new Promise(r => { let b = ''; req.on('data', d => b += d); req.on('end', () => r(b)); });

https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(crt) }, async (req, res) => {
  const u = new URL(req.url, 'https://127.0.0.1');
  const raw = await body(req), h = req.headers;
  // --- PayPal
  if (req.method === 'POST' && u.pathname === '/v1/oauth2/token') {
    const given = Buffer.from((h.authorization || '').replace(/^Basic /, ''), 'base64').toString();
    if (given !== CREDS.paypalClientId + ':' + CREDS.paypalSecret) return send(res, 401, { error: 'invalid_client', error_description: 'Client Authentication failed' });
    return send(res, 200, { access_token: 'A21-DEMO-ACCESS-TOKEN', token_type: 'Bearer', expires_in: 32000 });
  }
  if (u.pathname.startsWith('/v1/') && h.authorization !== 'Bearer A21-DEMO-ACCESS-TOKEN') return send(res, 401, { name: 'AUTHENTICATION_FAILURE' });
  if (req.method === 'GET' && u.pathname === '/v1/reporting/transactions') {
    return send(res, 200, { transaction_details: demo('paypal-transactions.json').map(t => ({ transaction_info: {
      transaction_id: t.transactionId, invoice_id: t.ref, transaction_amount: { value: String(t.amount), currency_code: t.currency }, transaction_initiation_date: t.date + 'T10:00:00+0000' } })) });
  }
  if (req.method === 'POST' && u.pathname === '/v1/shipping/trackers-batch') {
    let n = 0; try { n = (JSON.parse(raw).trackers || []).length; pushed.push(...(JSON.parse(raw).trackers || [])); } catch { /* ignore */ }
    console.log('mock PayPal: received', n, 'tracker(s)');
    return send(res, 200, { tracker_identifiers: pushed.slice(-n).map(t => ({ transaction_id: t.transaction_id, tracking_number: t.tracking_number })), errors: [] });
  }
  // --- Shopify
  if (u.pathname.startsWith('/admin/api/')) {
    if (h['x-shopify-access-token'] !== CREDS.shopifyToken) return send(res, 401, { errors: '[API] Invalid API key or access token' });
    if (req.method === 'GET' && /\/shop\.json$/.test(u.pathname)) return send(res, 200, { shop: { name: 'Demo Shop', myshopify_domain: CREDS.shopDomain } });
    if (req.method === 'GET' && /\/orders\.json$/.test(u.pathname)) {
      return send(res, 200, { orders: demo('shopify-orders.json').map((o, i) => ({
        id: 5000000 + i + 1, name: o.ref, total_price: String(o.amount), currency: o.currency, created_at: o.date + 'T09:00:00+01:00', fulfillment_status: o.fulfillmentStatus || null,
        fulfillments: o.trackingNumber ? [{ tracking_number: o.trackingNumber, tracking_company: o.carrier }] : [] })) });
    }
  }
  send(res, 404, { error: 'not found' });
}).listen(port, '127.0.0.1', () => console.log(`mock PayPal+Shopify on https://127.0.0.1:${port}  (cert: ${crt})`));
