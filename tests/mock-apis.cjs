#!/usr/bin/env node
'use strict';
// Local HTTPS mock of the PayPal and Shopify endpoints this tool uses. For screenshots, demos and tests only.
// Never contacts the real services. Serves the same sample orders as demo mode, in the real API shapes
// (Shopify OAuth client-credentials token exchange + GraphQL, PayPal Orders v2 / captures / sale / trackers).
//   node tests/mock-apis.cjs [port] [certDir]      default port 4959, certDir ./.mock-certs
//   Point the app at it:  SYNTH_PAYPAL_SYNC_PAYPAL_BASE_URL=https://127.0.0.1:4959
//                         SYNTH_PAYPAL_SYNC_SHOPIFY_BASE_URL=https://127.0.0.1:4959
//                         NODE_EXTRA_CA_CERTS=<certDir>/cert.pem
const https = require('node:https'), fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process');

// Fake credentials (obviously not real). The mock accepts exactly these.
const CREDS = {
  paypalClientId: 'ADEMO-SYNTH-0000000000000000000000000000000000000000000000000000000000-SANDBOX',
  paypalSecret: 'EDEMO-SYNTH-0000000000000000000000000000000000000000000000000000000000-SECRET',
  shopDomain: 'demo-shop.myshopify.com',
  shopifyClientId: '00000000demo00000000demo00000000',
  shopifyClientSecret: 'shpss_demo0000000000000000000000000000',
  shopifyToken: 'shpat_demo0000000000000000000000000000' // legacy custom app token
};
if (require.main !== module) { module.exports = { CREDS }; return; }

const port = Number(process.argv[2]) || 4959;
const certDir = path.resolve(process.argv[3] || path.join(__dirname, '..', '.mock-certs'));
const orders = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'demo', 'shopify-orders.json'), 'utf8'));
const pp = require('../src/demo-paypal').create();
let failedOnce = false;
const CC_TOKEN = 'shpat_mock_client_credentials_token';

fs.mkdirSync(certDir, { recursive: true, mode: 0o700 });
const key = path.join(certDir, 'key.pem'), crt = path.join(certDir, 'cert.pem');
if (!fs.existsSync(crt)) {
  cp.execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', crt, '-days', '30', '-subj', '/CN=localhost',
    '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1'], { stdio: 'ignore' });
}
const send = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
const body = req => new Promise(r => { let b = ''; req.on('data', d => b += d); req.on('end', () => r(b)); });

https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(crt) }, async (req, res) => {
  const u = new URL(req.url, 'https://127.0.0.1');
  const raw = await body(req), h = req.headers;

  // --- Shopify
  if (req.method === 'POST' && u.pathname === '/admin/oauth/access_token') {
    const f = new URLSearchParams(raw);
    if (f.get('grant_type') !== 'client_credentials' || f.get('client_id') !== CREDS.shopifyClientId || f.get('client_secret') !== CREDS.shopifyClientSecret)
      return send(res, 400, { error: 'invalid_client', error_description: 'Client authentication failed' });
    return send(res, 200, { access_token: CC_TOKEN, scope: 'read_orders', expires_in: 86399 });
  }
  if (u.pathname.startsWith('/admin/api/') && /graphql\.json$/.test(u.pathname)) {
    const t = h['x-shopify-access-token'];
    if (t !== CC_TOKEN && t !== CREDS.shopifyToken) return send(res, 401, { errors: '[API] Invalid API key or access token' });
    let q = ''; try { q = JSON.parse(raw).query || ''; } catch { /* ignore */ }
    if (/SynthPing/.test(q)) return send(res, 200, { data: { shop: { name: 'Demo Shop', myshopifyDomain: CREDS.shopDomain }, currentAppInstallation: { accessScopes: [{ handle: 'read_orders' }] } } });
    if (/SynthOrders/.test(q)) return send(res, 200, { data: { orders: { pageInfo: { hasNextPage: false, endCursor: null }, edges: orders.map(node => ({ node })) } } });
    return send(res, 200, { errors: [{ message: 'unknown query' }] });
  }

  // --- PayPal (same logic as demo mode)
  if (req.method === 'POST' && u.pathname === '/v1/oauth2/token') {
    const given = Buffer.from((h.authorization || '').replace(/^Basic /, ''), 'base64').toString();
    if (given !== CREDS.paypalClientId + ':' + CREDS.paypalSecret) return send(res, 401, { error: 'invalid_client', error_description: 'Client Authentication failed' });
    return send(res, 200, { access_token: 'A21-DEMO-ACCESS-TOKEN', token_type: 'Bearer', expires_in: 32000 });
  }
  if ((u.pathname.startsWith('/v1/') || u.pathname.startsWith('/v2/'))) {
    if (h.authorization !== 'Bearer A21-DEMO-ACCESS-TOKEN') return send(res, 401, { name: 'AUTHENTICATION_FAILURE' });
    let b = null; try { b = raw ? JSON.parse(raw) : null; } catch { /* ignore */ }
    // Test hook: the first write whose body contains SYNTH_MOCK_FAIL fails once (to prove the automation pauses itself).
    if (req.method === 'POST' && process.env.SYNTH_MOCK_FAIL && !failedOnce && raw.includes(process.env.SYNTH_MOCK_FAIL)) { failedOnce = true; console.log('mock PayPal: write', u.pathname, '-> 500 (injected)'); return send(res, 500, { name: 'INTERNAL_SERVER_ERROR' }); }
    const r = pp.handle(req.method, u.pathname, b);
    if (req.method === 'POST') console.log('mock PayPal: write', u.pathname, '->', r.status);
    return send(res, r.status, r.json);
  }
  send(res, 404, { error: 'not found' });
}).listen(port, '127.0.0.1', () => console.log(`mock PayPal+Shopify on https://127.0.0.1:${port}  (cert: ${crt})`));
