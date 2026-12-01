// Installable on phones (Dec 1, the Nov 30 audit): the web app manifest is served with its own type, names Mise, points
// at icons that exist, and the page links it. The address is reserved, so no account can take it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from './helpers.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bt-manifest-'));
let server, BASE;
before(async () => { ({ server, base: BASE } = await startServer({ ...process.env, DATA_DIR: dir, OWNER_EMAIL: 'owner@manifest.test', SUPERADMIN_EMAIL: 'tommy@manifest.test', PREP_WEEKLY: 'off' })); });
after(() => { server?.kill(); fs.rmSync(dir, { recursive: true, force: true }); });

test('the manifest is served, names Mise, and every icon in it exists', async () => {
  const r = await fetch(BASE + '/manifest.webmanifest');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /application\/manifest\+json/);
  const m = await r.json();
  assert.equal(m.short_name, 'Mise');
  assert.equal(m.display, 'standalone');
  assert.ok(m.icons.some((i) => i.sizes === '512x512') && m.icons.some((i) => i.sizes === '192x192'));
  for (const i of m.icons) { const x = await fetch(BASE + i.src); assert.equal(x.status, 200, i.src); assert.equal(x.headers.get('content-type'), 'image/png'); }
});

test('the page links the manifest', async () => {
  const html = await (await fetch(BASE + '/')).text();
  assert.match(html, /<link rel="manifest" href="\/manifest\.webmanifest"/);
});
