'use strict';
/*
 * httpc.js — winziger HTTPS-JSON-Helfer (abhängigkeitsfrei, nur Node-Standardlib).
 * Wird nur im LIVE-Modus genutzt. Im Demo-Modus findet KEIN Netzwerkzugriff statt.
 */
const https = require('https');
const { URL } = require('url');

function request(opts) {
  const o = opts || {};
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(o.url); } catch (e) { return reject(new Error('ungültige URL')); }
    if (u.protocol !== 'https:') return reject(new Error('nur HTTPS erlaubt'));

    const headers = Object.assign({}, o.headers || {});
    let payload = null;
    if (o.body != null) {
      payload = typeof o.body === 'string' ? o.body : JSON.stringify(o.body);
      if (!headers['content-type'] && !headers['Content-Type']) headers['content-type'] = 'application/json';
      headers['content-length'] = Buffer.byteLength(payload);
    }

    const req = https.request({
      method: o.method || 'GET',
      hostname: u.hostname,
      port: u.port || 443,
      path: u.pathname + u.search,
      headers
    }, res => {
      let raw = '';
      res.on('data', d => { raw += d; if (raw.length > 8 * 1024 * 1024) req.destroy(); });
      res.on('end', () => {
        let json = null;
        try { json = raw ? JSON.parse(raw) : null; } catch (e) { /* kein JSON */ }
        resolve({ status: res.statusCode, json, text: raw });
      });
    });
    req.on('error', reject);
    req.setTimeout(o.timeoutMs || 20000, () => { req.destroy(new Error('Zeitüberschreitung')); });
    if (payload != null) req.write(payload);
    req.end();
  });
}

module.exports = { request };
