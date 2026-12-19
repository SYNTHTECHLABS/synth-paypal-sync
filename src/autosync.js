'use strict';
/*
 * autosync.js — settings for the optional automatic run (pure functions, no I/O).
 *
 * Three modes:
 *   off       nothing runs by itself (default)
 *   preview   every N minutes a preview is created and shown on the dashboard; NOTHING is written to PayPal
 *   transfer  every N minutes the preview is created AND what PayPal confirms is transferred, with the same safeguards as the manual
 *             transfer (PayPal confirms the payment, already-tracked is skipped, one write at a time, read-back, stop at the first problem).
 *             Needs your explicit acknowledgement. After any failed or unconfirmed write the automation PAUSES until you resume it.
 */
const MODES = ['off', 'preview', 'transfer'];
const MIN_INTERVAL = 5, MAX_INTERVAL = 1440, DEFAULT_INTERVAL = 30;
const INTERVALS = [5, 15, 30, 60, 120, 360, 720, 1440];
const LOG_KEEP = 30;

function settings(cfg) {
  const a = (cfg && cfg.autoSync) || {};
  const n = Math.round(Number(a.intervalMinutes));
  return {
    mode: MODES.includes(a.mode) ? a.mode : 'off',
    intervalMinutes: Math.min(MAX_INTERVAL, Math.max(MIN_INTERVAL, Number.isFinite(n) && n > 0 ? n : DEFAULT_INTERVAL)),
    acknowledged: a.acknowledged === true,
    pausedReason: String(a.pausedReason || '').slice(0, 300),
    pausedAt: a.pausedAt || ''
  };
}

// Validates a settings change from the dashboard. Returns { ok, next } or { ok:false, message }.
function change(cfg, body) {
  const b = body || {}, cur = settings(cfg);
  const mode = b.mode === undefined ? cur.mode : b.mode;
  if (!MODES.includes(mode)) return { ok: false, message: 'Unknown mode' };
  const iv = b.intervalMinutes === undefined ? cur.intervalMinutes : Number(b.intervalMinutes);
  if (!Number.isFinite(iv) || iv < MIN_INTERVAL || iv > MAX_INTERVAL) return { ok: false, message: 'Interval must be between ' + MIN_INTERVAL + ' and ' + MAX_INTERVAL + ' minutes' };
  const ack = b.acknowledge === true || (b.acknowledge === undefined && cur.acknowledged);
  if (mode === 'transfer' && !ack) return { ok: false, message: 'Automatic transfer needs your acknowledgement (acknowledge:true).' };
  const resume = b.resume === true || mode !== cur.mode; // switching the mode also lifts a pause
  return { ok: true, next: { mode, intervalMinutes: Math.round(iv), acknowledged: mode === 'transfer' ? true : false, pausedReason: resume ? '' : cur.pausedReason, pausedAt: resume ? '' : cur.pausedAt } };
}

const trim = (log, entry) => log.concat([entry]).slice(-LOG_KEEP);

module.exports = { MODES, INTERVALS, MIN_INTERVAL, MAX_INTERVAL, DEFAULT_INTERVAL, LOG_KEEP, settings, change, trim };
