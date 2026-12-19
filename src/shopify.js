'use strict';
/*
 * shopify.js — minimal, READ-ONLY Shopify Admin client (dependency-free).
 *
 * Two ways to authenticate (pick in the setup wizard):
 *   client_credentials  Apps created in the Shopify Dev Dashboard (the current way, required for new apps):
 *                       Client ID + Client secret are exchanged for a short-lived Admin API token (about 24 h).
 *                       Works when the app and the shop belong to the same Shopify organization.
 *   legacy              Old custom apps created in the shop admin before 2026: a static Admin API token (shpat_…).
 * Credentials come ONLY from the local config.json. The query asks for no customer data (no names, e-mails, addresses).
 */
const { request } = require('./httpc');

const DEFAULT_API_VERSION = '2026-10';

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
function validShop(shop) {
  const h = normShop(shop);
  if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(h)) throw new Error('Shop domain must look like yourshop.myshopify.com');
  return h;
}

function guidance(status, code, message) {
  const s = String(code || '') + ' ' + String(message || '');
  if (/shop_not_permitted|cannot be performed on this shop/i.test(s))
    return 'Client credentials only work when the app and the shop belong to the same Shopify organization. Create the app in the organization that owns the shop (see docs/API-KEYS.md).';
  if (/invalid_client|invalid_api_key|unauthorized_client|invalid client/i.test(s) || status === 401)
    return 'Check Client ID and Client secret: they must come from the same, installed Dev Dashboard app. The secret is not an access token.';
  if (/scope|permission|forbidden/i.test(s) || status === 403)
    return 'Release a new app version with the read_orders scope and approve it in the shop.';
  if (/not_installed|not installed/i.test(s)) return 'Install the app in the shop, approve its permissions, then test again.';
  if (status === 429) return 'Shopify is throttling requests. Try again in a moment.';
  return 'Check the shop domain, that the app is installed in this shop and that its permissions are released.';
}

const tokenCache = { key: '', token: '', expires: 0 };

// -> { token, mode }
async function getToken(cfg) {
  const mode = cfg.shopifyAuth === 'legacy' ? 'legacy' : 'client_credentials';
  const host = validShop(cfg.shopDomain);
  if (mode === 'legacy') {
    if (!cfg.shopifyToken) throw new Error('Shopify Admin API token missing');
    return { token: cfg.shopifyToken, mode };
  }
  if (!cfg.shopifyClientId || !cfg.shopifyClientSecret) throw new Error('Shopify Client ID and Client secret are required');
  const key = host + '|' + cfg.shopifyClientId + '|' + cfg.shopifyClientSecret;
  if (tokenCache.key === key && tokenCache.expires > Date.now() && tokenCache.token) return { token: tokenCache.token, mode };
  const r = await request({
    method: 'POST',
    url: origin(host) + '/admin/oauth/access_token',
    headers: { 'content-type': 'application/x-www-form-urlencoded', 'accept': 'application/json' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: cfg.shopifyClientId, client_secret: cfg.shopifyClientSecret }).toString()
  });
  const b = r.json || {};
  if (r.status !== 200 || typeof b.access_token !== 'string' || !b.access_token) {
    const code = String(b.error || 'token_failed').slice(0, 80), msg = String(b.error_description || b.message || 'no token issued').slice(0, 200);
    throw new Error('Shopify token exchange failed (HTTP ' + r.status + ', ' + code + '): ' + msg + '. ' + guidance(r.status, code, msg));
  }
  const ttl = Math.max(120, Math.min(86400, Number(b.expires_in) || 3600));
  tokenCache.key = key; tokenCache.token = b.access_token; tokenCache.expires = Date.now() + (ttl - 90) * 1000;
  return { token: b.access_token, mode };
}

async function graphql(cfg, query, variables) {
  const host = validShop(cfg.shopDomain);
  const { token } = await getToken(cfg);
  const ver = cfg.shopifyApiVersion || DEFAULT_API_VERSION;
  const r = await request({
    method: 'POST',
    url: origin(host) + '/admin/api/' + ver + '/graphql.json',
    headers: { 'x-shopify-access-token': token, 'content-type': 'application/json', 'accept': 'application/json' },
    body: { query, variables: variables || {} }
  });
  const errs = ((r.json && r.json.errors) || []);
  if (r.status !== 200 || !r.json || (Array.isArray(errs) && errs.length) || (!Array.isArray(errs) && errs)) {
    const msg = Array.isArray(errs) ? errs.map(e => e.message).join('; ') : String(errs || '');
    throw new Error('Shopify API HTTP ' + r.status + (msg ? ': ' + msg.slice(0, 300) : '') + '. ' + guidance(r.status, '', msg));
  }
  return r.json.data;
}

// Connection test: token exchange, shop name, granted scopes.
async function ping(cfg) {
  try {
    const data = await graphql(cfg, 'query SynthPing { shop { name myshopifyDomain } currentAppInstallation { accessScopes { handle } } }');
    const scopes = ((data.currentAppInstallation || {}).accessScopes || []).map(x => x.handle);
    const readOrders = scopes.includes('read_orders') || scopes.includes('write_orders');
    const name = (data.shop && data.shop.name) || cfg.shopDomain;
    return readOrders
      ? { ok: true, message: 'Shopify connection ok: ' + name + ' (orders readable)', scopes }
      : { ok: false, message: 'Connected to ' + name + ', but the read_orders scope is missing. Release a new app version with read_orders and approve it in the shop.', scopes };
  } catch (e) { return { ok: false, message: e.message }; }
}

const ORDERS_QUERY = `query SynthOrders($first: Int!, $after: String, $filter: String!) {
  orders(first: $first, after: $after, sortKey: CREATED_AT, reverse: true, query: $filter) {
    pageInfo { hasNextPage endCursor }
    edges { node {
      id legacyResourceId name createdAt displayFinancialStatus
      totalPriceSet { shopMoney { amount currencyCode } }
      transactions(first: 20) { kind status gateway formattedGateway receiptJson
        paymentDetails { __typename ... on CardPaymentDetails { company paymentMethodName } }
        amountSet { presentmentMoney { amount currencyCode } } }
      fulfillments(first: 20) { status trackingInfo { number company } }
    } }
  }
}`;

// Orders created since `sinceISO` (YYYY-MM-DD), newest first. -> raw GraphQL order nodes
async function fetchOrders(cfg, sinceISO, limit) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sinceISO)) throw new Error('Invalid start date');
  const max = Math.max(1, Math.min(1000, Number(limit) || 250));
  const out = []; let after = null;
  do {
    const data = await graphql(cfg, ORDERS_QUERY, { first: Math.min(50, max - out.length), after, filter: 'created_at:>=' + sinceISO });
    const conn = data && data.orders;
    if (!conn || !Array.isArray(conn.edges)) throw new Error('Shopify returned no order list');
    for (const e of conn.edges) out.push(e.node);
    after = (conn.pageInfo && conn.pageInfo.endCursor) || null;
    if (!conn.pageInfo || !conn.pageInfo.hasNextPage || !after) break;
  } while (out.length < max);
  return out;
}

module.exports = { DEFAULT_API_VERSION, normShop, validShop, guidance, getToken, graphql, ping, fetchOrders };
