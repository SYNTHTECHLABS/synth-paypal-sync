'use strict';
/*
 * paypal.js — minimaler PayPal-REST-Client (abhängigkeitsfrei).
 * Nur was der Tracking-Sync braucht: OAuth-Token, Transaktionssuche, Tracking hinzufügen.
 * Zugangsdaten kommen NUR aus der lokalen config.json (Setup-Assistent). Nichts wird im Repo gespeichert.
 *
 * SCHREIBEN (addTracking) ist eine PRODUKTIVE Aktion → der Server ruft es nur nach Bestätigung auf.
 */
const { request } = require('./httpc');

function base(env) {
  return (String(env).toLowerCase() === 'live')
    ? 'https://api-m.paypal.com'
    : 'https://api-m.sandbox.paypal.com';
}

// OAuth2 Client-Credentials -> access_token
async function getToken(env, clientId, secret) {
  if (!clientId || !secret) throw new Error('PayPal-Zugangsdaten fehlen');
  const basic = Buffer.from(clientId + ':' + secret).toString('base64');
  const r = await request({
    method: 'POST',
    url: base(env) + '/v1/oauth2/token',
    headers: { 'authorization': 'Basic ' + basic, 'content-type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials'
  });
  if (r.status === 200 && r.json && r.json.access_token) return r.json.access_token;
  const msg = (r.json && (r.json.error_description || r.json.error)) || ('HTTP ' + r.status);
  throw new Error('PayPal-Login fehlgeschlagen: ' + msg);
}

// Verbindungstest (nur Token holen; verrät keine Daten)
async function ping(env, clientId, secret) {
  try { await getToken(env, clientId, secret); return { ok: true, message: 'PayPal-Verbindung ok (' + (String(env).toLowerCase() === 'live' ? 'Live' : 'Sandbox') + ').' }; }
  catch (e) { return { ok: false, message: e.message }; }
}

// Transaktionssuche (Reporting-API). Datumsbereich max. 31 Tage; Daten erst nach einigen Stunden verfügbar.
// -> [{ transactionId, ref, amount, currency, date }]
async function searchTransactions(env, accessToken, startISO, endISO) {
  const qs = new URLSearchParams({
    start_date: startISO, end_date: endISO,
    fields: 'transaction_info', page_size: '100', page: '1'
  }).toString();
  const r = await request({
    method: 'GET',
    url: base(env) + '/v1/reporting/transactions?' + qs,
    headers: { 'authorization': 'Bearer ' + accessToken }
  });
  if (r.status !== 200 || !r.json) {
    const msg = (r.json && (r.json.message || r.json.name)) || ('HTTP ' + r.status);
    throw new Error('PayPal-Transaktionssuche fehlgeschlagen: ' + msg);
  }
  const out = [];
  for (const d of (r.json.transaction_details || [])) {
    const ti = d.transaction_info || {};
    const amt = ti.transaction_amount || {};
    out.push({
      transactionId: ti.transaction_id || '',
      ref: ti.invoice_id || ti.custom_field || '',
      amount: amt.value != null ? Math.abs(Number(amt.value)) : null,
      currency: amt.currency_code || '',
      date: ti.transaction_initiation_date || ''
    });
  }
  return out;
}

// Tracking hinzufügen (trackers-batch). batchPayload = { trackers: [...] }.
// -> { ok, status, result }  (result enthält PayPal-Antwort; bei Teil-Fehlern pro Tracker lesbar)
async function addTracking(env, accessToken, batchPayload) {
  const r = await request({
    method: 'POST',
    url: base(env) + '/v1/shipping/trackers-batch',
    headers: { 'authorization': 'Bearer ' + accessToken, 'content-type': 'application/json' },
    body: batchPayload
  });
  const ok = r.status >= 200 && r.status < 300;
  return { ok, status: r.status, result: r.json || r.text || null };
}

module.exports = { base, getToken, ping, searchTransactions, addTracking };
