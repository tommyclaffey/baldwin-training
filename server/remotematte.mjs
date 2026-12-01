// Bottle scanner · hosted cut-out edge (Nov 30). Tommy: "the cleanest one is always the best option"; BiRefNet is cleaner
// than IS-Net but too heavy for our server (6–7 s a cut and 8–11 GB on a Mac, Nov 30), so it runs on fal's GPUs instead.
// Plan and prices: Tommy's vault, Apps/The Baldwin Training Book/(C) Mise — Bottle Scanner, BiRefNet Pricing (Nov 30 2026).md
//
// Switched off until Railway has FAL_KEY. With it, the scanner sends fal the cropped bottle (never the whole photo) and
// takes back BiRefNet's mask; everything after that (bottle shape, edges, the beige picture) runs here as before.
// Any problem (no answer in time, an error, a mask we can't read) falls back to IS-Net on our own server, so a scan
// never fails because fal did. After a failure, fal is skipped for a few minutes so scans stay quick while it's down.
//
// Settings (Railway): FAL_KEY (on) · SCANNER_REMOTE=off (off even with a key) · SCANNER_REMOTE_MS (wait, default 12000)
// · FAL_BIREFNET_MODEL (default "General Use (Light)" = BiRefNet, the full general model) · FAL_URL (tests only).

const ENDPOINT = 'https://fal.run/fal-ai/birefnet/v2';
const MODEL = 'General Use (Light)';
const PAUSE_MS = 5 * 60e3; // after a failure, skip fal this long
const MAX_MASK_BYTES = 16e6;
// A mask that comes back as a link must be on fal's own storage (never an address fal's answer could point us anywhere).
const MASK_HOSTS = [/(^|\.)fal\.media$/i, /(^|\.)fal\.run$/i, /(^|\.)fal\.ai$/i];
const GCS_PATH = /^\/falserverless\//; // storage.googleapis.com/falserverless/…

export const remoteMatteOn = () => !!process.env.FAL_KEY && process.env.SCANNER_REMOTE !== 'off';

const state = { pausedUntil: 0, used: 0, failed: 0, lastError: null, lastMs: null };
/** For Super Admin / logs: is it on, how it's going (never the key). */
export const remoteMatteStatus = () => ({ on: remoteMatteOn(), paused: Date.now() < state.pausedUntil, used: state.used, failed: state.failed, lastError: state.lastError, lastMs: state.lastMs });
/** Tests only. */
export const resetRemoteMatte = () => Object.assign(state, { pausedUntil: 0, used: 0, failed: 0, lastError: null, lastMs: null });

const fail = (msg) => { const e = new Error(msg); e.remote = true; return e; };

function maskUrlOk(u) {
  if (u.startsWith('data:image/')) return true;
  let url; try { url = new URL(u); } catch { return false; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
  if (MASK_HOSTS.some((h) => h.test(url.hostname))) return true;
  return url.hostname === 'storage.googleapis.com' && GCS_PATH.test(url.pathname);
}

async function readMask(u, signal) {
  if (u.startsWith('data:')) {
    const comma = u.indexOf(',');
    if (comma < 0 || !/;base64$/i.test(u.slice(0, comma))) throw fail('fal sent a mask we can’t read');
    const buf = Buffer.from(u.slice(comma + 1), 'base64');
    if (buf.length > MAX_MASK_BYTES) throw fail('fal’s mask was too big');
    return buf;
  }
  const res = await fetch(u, { signal, redirect: 'error' });
  if (!res.ok) throw fail(`fal’s mask didn’t download (${res.status})`);
  const len = Number(res.headers.get('content-length') || 0);
  if (len > MAX_MASK_BYTES) throw fail('fal’s mask was too big');
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_MASK_BYTES) throw fail('fal’s mask was too big');
  return buf;
}

/**
 * BiRefNet's 0–1 map for the cropped bottle, at the crop's size (same shape as cutout.mjs matteMask), or null when fal
 * is off or paused. Throws on a failed call (the caller falls back to IS-Net).
 */
export async function falMatte({ sharp }, rgbCrop, cw, ch) {
  if (!remoteMatteOn() || Date.now() < state.pausedUntil) return null;
  const t0 = Date.now();
  const wait = Math.max(2000, Number(process.env.SCANNER_REMOTE_MS) || 12000);
  const signal = AbortSignal.timeout(wait);
  try {
    const jpg = await sharp(rgbCrop, { raw: { width: cw, height: ch, channels: 3 } }).jpeg({ quality: 92 }).toBuffer();
    const res = await fetch(process.env.FAL_URL || ENDPOINT, {
      method: 'POST',
      signal,
      redirect: 'error',
      headers: { Authorization: `Key ${process.env.FAL_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        image_url: `data:image/jpeg;base64,${jpg.toString('base64')}`,
        model: process.env.FAL_BIREFNET_MODEL || MODEL,
        operating_resolution: '1024x1024',
        mask_only: true, // just the mask: less to send back, no foreground step we'd redo anyway
        sync_mode: true, // the mask comes back in the answer and isn't kept in fal's request history
        output_format: 'png',
      }),
    });
    if (!res.ok) throw fail(`fal answered ${res.status}: ${(await res.text().catch(() => '')).slice(0, 160)}`);
    const body = await res.json().catch(() => null);
    const u = body?.image?.url;
    if (typeof u !== 'string' || !maskUrlOk(u)) throw fail('fal’s answer had no mask we could use');
    const buf = await readMask(u, signal);
    const g = await sharp(buf, { limitInputPixels: 2304 * 2304 * 2 }).removeAlpha().greyscale().resize(cw, ch, { fit: 'fill', kernel: 'cubic' }).raw().toBuffer();
    // Same 0–1 stretch as the local models, so the steps after it behave the same.
    let lo = 255, hi = 0; for (const v of g) { if (v < lo) lo = v; if (v > hi) hi = v; }
    if (hi - lo < 16) throw fail('fal’s mask was empty');
    const f = new Float32Array(cw * ch); for (let i = 0; i < f.length; i++) f[i] = (g[i] - lo) / (hi - lo);
    state.used++; state.lastMs = Date.now() - t0; state.lastError = null;
    return f;
  } catch (e) {
    state.failed++; state.pausedUntil = Date.now() + PAUSE_MS;
    state.lastError = e.name === 'TimeoutError' || e.name === 'AbortError' ? `fal took longer than ${wait / 1000} s` : String(e.message).slice(0, 200);
    throw fail(state.lastError);
  }
}
