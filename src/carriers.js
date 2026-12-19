'use strict';
/*
 * carriers.js — carrier handling for the PayPal tracking sync (pure, no network).
 *
 * The carrier is taken from Shopify (fulfillment trackingInfo.company) and translated to a PayPal
 * carrier code. You never have to pick one by hand, but you can:
 *   mode "auto"  (default): use what Shopify says; fall back to your default if Shopify says nothing.
 *   mode "fixed": always use your default carrier.
 *   per shipment: override the carrier in the plan before you transfer.
 * A carrier Shopify names but that has no PayPal code of its own is sent as OTHER + its name.
 */
const OPTIONS = [
  ['DHL', 'DHL (global)'], ['DE_DHL', 'DHL Germany'], ['DPD', 'DPD (global)'], ['DPD_DE', 'DPD Germany'], ['DPD_FR', 'DPD France'],
  ['GLS', 'GLS'], ['UPS', 'UPS'], ['FEDEX', 'FedEx'],
  ['FR_COLIS', 'Colissimo (France)'], ['FR_COLISSIMO', 'Colissimo (global)'], ['FR_MONDIAL', 'Mondial Relay'],
  ['CHRONOPOST_FR', 'Chronopost France'], ['LA_POSTE_SUIVI', 'La Poste'],
  ['OTHER', 'Other carrier (name required)']
];
const CODES = OPTIONS.map(o => o[0]);
const ALLOWED = new Set(CODES);
const clean = x => String(x == null ? '' : x).trim();

// Shopify "tracking company" text -> PayPal code ('' = not recognised)
function recognize(company) {
  const s = clean(company).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (!s) return '';
  if (/mondial/.test(s)) return 'FR_MONDIAL';
  if (/chronopost/.test(s)) return 'CHRONOPOST_FR';
  if (/colissimo/.test(s)) return 'FR_COLIS';
  if (/la\s*poste/.test(s)) return 'LA_POSTE_SUIVI';
  if (/dpd/.test(s)) return /germany|deutschland|\bde\b/.test(s) ? 'DPD_DE' : /france|\bfr\b/.test(s) ? 'DPD_FR' : 'DPD';
  if (/\bups\b/.test(s)) return 'UPS';
  if (/fedex/.test(s)) return 'FEDEX';
  if (/dhl/.test(s)) return /germany|deutschland|paket/.test(s) ? 'DE_DHL' : 'DHL';
  if (/\bgls\b/.test(s)) return 'GLS';
  return '';
}

function settings(cfg) {
  const c = cfg || {};
  return {
    mode: c.carrierMode === 'fixed' ? 'fixed' : 'auto',
    defaultCarrier: ALLOWED.has(c.defaultCarrier) ? c.defaultCarrier : 'OTHER',
    defaultName: clean(c.defaultCarrierName).slice(0, 60)
  };
}

/*
 * resolve(item, cfg, override) -> { code, name, source }
 *   item: { carrierRaw }   (what Shopify calls the carrier, may be '')
 *   override: optional PayPal code (or { code, name }) chosen for this one shipment
 */
function resolve(item, cfg, override) {
  const s = settings(cfg);
  const raw = clean(item && item.carrierRaw);
  const ov = override && typeof override === 'object' ? override : { code: override, name: '' };
  if (ov.code && ALLOWED.has(ov.code)) return { code: ov.code, name: ov.code === 'OTHER' ? (clean(ov.name) || raw || s.defaultName).slice(0, 60) : '', source: 'manual' };
  if (s.mode === 'fixed') return { code: s.defaultCarrier, name: s.defaultCarrier === 'OTHER' ? s.defaultName : '', source: 'fixed default' };
  const rec = recognize(raw);
  if (rec) return { code: rec, name: '', source: 'Shopify' };
  if (raw) return { code: 'OTHER', name: raw.slice(0, 60), source: 'Shopify (name only)' };
  return { code: s.defaultCarrier, name: s.defaultCarrier === 'OTHER' ? s.defaultName : '', source: 'default (Shopify gave none)' };
}

module.exports = { OPTIONS, CODES, ALLOWED, recognize, settings, resolve };
