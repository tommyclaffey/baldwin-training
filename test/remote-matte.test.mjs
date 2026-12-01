// Bottle scanner · BiRefNet on fal (Nov 30). A fake fal answers on a local port; no real call, no key, no models.
// Checks: off without a key, what we send, reading the mask, every failure falls back (and pauses fal), a mask link on
// another host is never fetched, and cutBottle uses the hosted edge first, IS-Net after a failure.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import sharp from 'sharp';
import { falMatte, remoteMatteOn, remoteMatteStatus, resetRemoteMatte } from '../server/remotematte.mjs';
import { cutBottle } from '../server/cutout.mjs';

const W = 300, H = 600; // a dark bottle (x 110–190, y 60–560) on a light wall
const inBottle = (x, y) => x >= 110 && x < 190 && y >= 60 && y < 560;
const photoRgb = Buffer.alloc(W * H * 3);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) photoRgb.fill(inBottle(x, y) ? 40 : 225, (y * W + x) * 3, (y * W + x) * 3 + 3);
const maskPng = async (w, h, f) => { const b = Buffer.alloc(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) b[y * w + x] = f(x, y) ? 255 : 0; return sharp(b, { raw: { width: w, height: h, channels: 1 } }).png().toBuffer(); };

let server, url, reply, calls, maskHits;
before(async () => {
  server = http.createServer((req, res) => {
    if (req.url.startsWith('/mask')) { maskHits++; res.writeHead(200, { 'Content-Type': 'image/png' }); return res.end(Buffer.alloc(10)); }
    let body = ''; req.on('data', (c) => { body += c; }); req.on('end', () => { const b = JSON.parse(body); calls.push({ headers: req.headers, body: b }); reply(res, b); });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${server.address().port}/fal`;
});
after(() => server.close());
beforeEach(() => {
  resetRemoteMatte(); calls = []; maskHits = 0;
  Object.assign(process.env, { FAL_KEY: 'test-key', FAL_URL: url, SCANNER_REMOTE_MS: '2000' });
  delete process.env.SCANNER_REMOTE; delete process.env.FAL_BIREFNET_MODEL;
});
// Like the real model: the bottle is whatever is dark in the picture it was sent (fal gets the crop, not the photo).
const fromSent = () => { reply = async (res, b) => { const img = sharp(Buffer.from(b.image_url.split(',')[1], 'base64')).greyscale().resize(1024, 1024, { fit: 'fill' }); const g = await img.raw().toBuffer(); const m = Buffer.alloc(1024 * 1024); for (let i = 0; i < m.length; i++) m[i] = g[i] < 128 ? 255 : 0; const png = await sharp(m, { raw: { width: 1024, height: 1024, channels: 1 } }).png().toBuffer(); res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ image: { url: `data:image/png;base64,${png.toString('base64')}` } })); }; };
const okWith = async (f) => { const png = await maskPng(1024, 1024, f); reply = (res) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ image: { url: `data:image/png;base64,${png.toString('base64')}`, width: 1024, height: 1024 } })); }; };

test('off without FAL_KEY, and with SCANNER_REMOTE=off', async () => {
  delete process.env.FAL_KEY;
  assert.equal(remoteMatteOn(), false);
  assert.equal(await falMatte({ sharp }, photoRgb, W, H), null);
  process.env.FAL_KEY = 'k'; process.env.SCANNER_REMOTE = 'off';
  assert.equal(remoteMatteOn(), false);
  assert.equal(await falMatte({ sharp }, photoRgb, W, H), null);
  assert.equal(calls.length, 0, 'nothing sent');
});

test('sends the crop as a JPEG with the key, asks for the mask only, reads it back at the crop size', async () => {
  await okWith((x, y) => inBottle(Math.round(x * W / 1024), Math.round(y * H / 1024)));
  const f = await falMatte({ sharp }, photoRgb, W, H);
  assert.equal(calls.length, 1);
  const { headers, body } = calls[0];
  assert.equal(headers.authorization, 'Key test-key');
  assert.match(body.image_url, /^data:image\/jpeg;base64,/);
  assert.deepEqual({ model: body.model, res: body.operating_resolution, mask: body.mask_only, sync: body.sync_mode }, { model: 'General Use (Light)', res: '1024x1024', mask: true, sync: true });
  const sent = await sharp(Buffer.from(body.image_url.split(',')[1], 'base64')).metadata();
  assert.deepEqual([sent.width, sent.height], [W, H], 'the crop, not more');
  assert.equal(f.length, W * H);
  assert.ok(f[300 * W + 150] > 0.9 && f[300 * W + 20] < 0.1, 'bottle in, wall out');
  assert.equal(remoteMatteStatus().used, 1);
});

test('an error answer throws, pauses fal, and the next scan skips it', async () => {
  reply = (res) => { res.writeHead(500); res.end('boom'); };
  await assert.rejects(falMatte({ sharp }, photoRgb, W, H), /fal answered 500/);
  const st = remoteMatteStatus();
  assert.equal(st.failed, 1); assert.equal(st.paused, true);
  assert.equal(await falMatte({ sharp }, photoRgb, W, H), null, 'paused: not tried');
  assert.equal(calls.length, 1);
});

test('no answer in time throws a plain message', async () => {
  reply = (res) => setTimeout(() => { try { res.end('{}'); } catch { /* closed */ } }, 3000);
  await assert.rejects(falMatte({ sharp }, photoRgb, W, H), /longer than 2 s/);
});

test('a mask link on another host is never fetched', async () => {
  const other = url.replace('/fal', '/mask.png');
  reply = (res) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ image: { url: other } })); };
  await assert.rejects(falMatte({ sharp }, photoRgb, W, H), /no mask we could use/);
  for (const u of ['https://evil.example/x.png', 'http://v3.fal.media/x.png', 'https://user:pw@v3.fal.media/x.png', 'https://storage.googleapis.com/other/x.png']) {
    resetRemoteMatte();
    reply = (res) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ image: { url: u } })); };
    await assert.rejects(falMatte({ sharp }, photoRgb, W, H), /no mask we could use/, u);
  }
  assert.equal(maskHits, 0);
});

test('an empty mask counts as a failure', async () => {
  await okWith(() => false);
  await assert.rejects(falMatte({ sharp }, photoRgb, W, H), /empty/);
});

// cutBottle with a stand-in local model (no ONNX files in CI): IS-Net's place is taken by a fake session that returns
// the bottle's shape, so we can see which one drew the edge.
const fakeOrt = { Tensor: class { constructor(type, data, dims) { Object.assign(this, { type, data, dims }); } } };
const fakeIsnet = { inputNames: ['in'], outputNames: ['out'], run: async () => { const S = 1024, d = new Float32Array(S * S); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) d[y * S + x] = x > 400 && x < 624 && y > 100 && y < 940 ? 1 : 0; return { out: { data: d } }; } };
const photoJpg = await sharp(photoRgb, { raw: { width: W, height: H, channels: 3 } }).jpeg({ quality: 95 }).toBuffer();
const BOX = [0.3, 0.08, 0.7, 0.95];

test('cutBottle: the hosted edge first when it works', async () => {
  fromSent();
  let localRuns = 0; const local = { ...fakeIsnet, run: async (...a) => { localRuns++; return fakeIsnet.run(...a); } };
  const cut = await cutBottle({ sharp, ort: fakeOrt, matte: local, matteKind: 'isnet', remote: (r, w, h) => falMatte({ sharp }, r, w, h), remoteKind: 'birefnet-fal' }, photoJpg, W, H, BOX, { select: 'matte', shape: false, straighten: false });
  assert.equal(cut.matteBy, 'birefnet-fal');
  assert.equal(localRuns, 0, 'IS-Net not run');
  assert.ok(Math.abs(cut.w - 80) <= 6 && Math.abs(cut.h - 500) <= 8, `the bottle's own size, 80 × 500 (${cut.w} × ${cut.h})`);
});

test('cutBottle: falls back to IS-Net when fal fails, and says why', async () => {
  reply = (res) => { res.writeHead(503); res.end('busy'); };
  const cut = await cutBottle({ sharp, ort: fakeOrt, matte: fakeIsnet, matteKind: 'isnet', remote: (r, w, h) => falMatte({ sharp }, r, w, h), remoteKind: 'birefnet-fal' }, photoJpg, W, H, BOX, { select: 'matte', shape: false, straighten: false });
  assert.equal(cut.matteBy, 'isnet');
  assert.match(cut.ms.remoteError, /fal answered 503/);
});
