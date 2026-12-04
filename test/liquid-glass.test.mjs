// Liquid glass (Dec 4, 2026). Tommy on the live Espresso Glass build: "these don't seem liquid glassy like the mobile, and
// they might be squared off, and it seems to not be per object but section"; on the Martini's Riffs to Know: "padding is
// off"; on the Cleanliness checklist: "hover state is off". Mise look only, except the riff padding, which is a content bug
// every look had (a linked riff cloned from the old last row got a divider but no room above it).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { basePage, baseIndex } from '../server/content.mjs';
import { classicPage } from '../server/classic.mjs';
import { startServer, startChrome } from './helpers.mjs';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const find = (n, f) => { if (f(n)) return n; for (const c of n.c || []) { const r = find(c, f); if (r) return r; } return null; };
const block = () => { const css = read('src/styles.css'); const a = css.indexOf('/* ══ Dec 4: Liquid glass'), b = css.indexOf('/* ══ Dec 4: liquid glass and light / dark for every look'); return css.slice(a, b > a ? b : undefined); }; // (Mise's; every other look's follows, test/brand-glass.test.mjs)

test('riffs: every row with a divider has the same room above it, linked or not; the last has neither', () => {
  const idx = baseIndex();
  const tpl = basePage(idx.find((x) => x.slug === 'classic/daiquiri').file);
  const riffs = (find(basePage('76-2').main, (n) => n.n === 'Riffs')?.c || []).filter((r) => (r.n || '').startsWith('Riff · '));
  const protos = { linkedRiff: riffs.find((r) => r.to), plainRiff: riffs.find((r) => !r.to) };
  const e = { id: 1, slug: 'classic/x', sort: 1, data: { name: 'X', family: 'Stirred', riffs: [
    { name: 'A', note: 'a' }, { name: 'B', note: 'b', link: '/classic/y' }, { name: 'C', note: 'c' }, { name: 'D', note: 'd', link: '/classic/z' }] } };
  const rows = find(classicPage(tpl, e, { all: [e], glassCard: () => null, protos }).main, (n) => n.n === 'Riffs').c.filter((k) => (k.n || '').startsWith('Riff · '));
  const divided = rows.slice(0, -1);
  assert.ok(divided.every((r) => r.st && r.sw), 'a divider under every row but the last');
  assert.deepEqual(new Set(divided.map((r) => JSON.stringify(r.pd))).size, 1, 'one padding for every divided row');
  assert.ok(divided[1].to && divided[1].pd?.[2] >= 10, 'the linked row (Vesper on the Martini) keeps its room above the line');
  const last = rows.at(-1);
  assert.ok(!last.sw && !(last.pd?.[2]), 'the last row: no divider, no bottom room');
});

test('liquid glass CSS: Mise only, a rim and sheen on glass, capsules per object, nothing clipped square', () => {
  const css = block().replace(/\/\*[\s\S]*?\*\//g, '');
  for (const sel of css.split('}').map((r) => r.split('{')[0].trim()).filter((s) => s && !s.startsWith('@') && !/^(from|to|\d)/.test(s))) {
    const parts = []; let depth = 0, cur = '';
    for (const ch of sel) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && !depth) { parts.push(cur); cur = ''; } else cur += ch; }
    parts.push(cur);
    for (const part of parts) assert.match(part.trim(), /^\.brand-mise\b/, 'Mise only: ' + part.trim().slice(0, 80));
  }
  assert.match(css, /--lq-rim:[^;]*inset 0 1px 0 rgb\(255 255 255/, 'a specular top edge');
  assert.match(css, /--lq-sheen: linear-gradient/, 'a sheen');
  assert.match(css, /\.fn:has\(> :is\(\.glass, \.gl-allergen\)\)[^{]*:not\([^{]*\.carousel[^{]*\{\s*overflow: visible !important;/, 'the plain boxes right around glass do not clip it');
  assert.match(css, /:is\(\.glass\.gl-chip, \.glass\.gl-btn\) \{[^}]*box-shadow: var\(--lq-rim\), var\(--glass-line\), var\(--lq-lift\)/, 'every capsule has its own rim and lift');
  assert.match(css, /\.mobile-brand \{[^}]*border-radius: 999px/, 'the phone bar: a logo capsule, not a band');
  assert.match(css, /\[data-name\^="Bottle · "\] \{[^}]*box-shadow: var\(--lq-rim\), var\(--glass-line\), var\(--lq-lift\) !important/, 'the shelf bottles are capsules too');
  // the checklist's hover and focus sit on the checkbox's own box: an outline pulled inside, never a ring outside it
  assert.match(css, /\.is-ctl\[role="checkbox"\]:hover \[data-name="Checkbox"\] \{ box-shadow: none; \}/, 'no ring outside the box');
  assert.match(css, /:not\(\[aria-checked="true"\]\):hover \[data-name="Checkbox"\] \{\s*outline: 2px solid var\(--eg-fig\); outline-offset: -2px;/, 'the hover ring sits inside the box');
  assert.match(css, /\.is-ctl\[role="checkbox"\]:focus-visible \{ outline: none; box-shadow: none !important; \}/, 'no focus band around the row');
  assert.match(css, /\.is-ctl\[role="checkbox"\]:focus-visible \[data-name="Checkbox"\] \{[^}]*outline-offset: -3px/);
  // light glass is lighter so the page shows through; the page's glows stay low enough for 4.5:1 muted type
  const T = read('src/lib/theme.ts'); assert.match(T, /glass: \{ fill: 0\.46, photo: 0\.74/);
  for (const m of css.matchAll(/rgb\(176 55 47 \/ \.(\d+)\), transparent/g)) assert.ok(+('0.' + m[1]) <= 0.11, 'light fig glow ≤ 11 %');
});


test('clean-up (Dec 4): the thermometer zone names are ink on Mise glass; wide diagrams keep their drawn size; the admin foot is backed', async () => {
  const T = await import('../src/lib/theme.ts');
  const page = JSON.parse(read('public/content/pages/31-2.json'));
  const themed = T.themePage(structuredClone(page), T.THEMES.mise);
  const labels = [];
  (function walk(n) { if (n.t === 'T' && /^(COLD|DANGER|HOT) /.test(n.s || '')) labels.push(n.f?.[0]?.c); (n.c || []).forEach(walk); })(themed.main);
  assert.equal(labels.length, 3); assert.ok(labels.every((c) => c !== '#FFFFFF'), 'not white on the light glass: ' + labels);
  const baldwin = T.themePage(structuredClone(page), T.THEMES.baldwin); const bl = [];
  (function walk(n) { if (n.t === 'T' && /^(COLD|DANGER|HOT) /.test(n.s || '')) bl.push(n.f?.[0]?.c); (n.c || []).forEach(walk); })(baldwin.main);
  assert.ok(bl.every((c) => c === '#FFFFFF'), 'The Baldwin keeps them white on its dark panel');
  const fn = read('src/components/FigmaNode.tsx');
  assert.match(fn, /const REFLOW = new Set\(\['wide', 'mid', 'big', 'fixh'\]\)/);
  assert.match(fn, /<DiagramContext\.Provider value>\{box\}<\/DiagramContext\.Provider>/, 'a swiping diagram tells its parts');
  const css = read('src/styles.css');
  assert.match(css, /\[data-name="Service timeline"\] \[data-name="Track"\] \{ overflow: visible !important; \}/);
  assert.match(css, /\.brand-mise \.admin-back \{ background-color: rgb\(249 247 245 \/ \.96\)/, 'the pinned link sits on a band');
});

/* ── In the browser (Mise demo): no glass is clipped by a box around it, chips are capsules, the riffs line up ── */
const root = new URL('..', import.meta.url).pathname;
const CHROME = process.env.CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
const BROWSER = CHROME && fs.existsSync(path.join(root, 'dist/index.html')) ? {} : { skip: 'needs a build (npm run build) and Chrome' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
test('browser: Mise glass is never clipped square, its chips are capsules, and riff rows share their padding', BROWSER, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bt-liquid-'));
  const { server, base } = await startServer({ ...process.env, DATA_DIR: dir, OWNER_EMAIL: 'owner@liquid.test', PREP_WEEKLY: 'off' });
  const { proc, port } = await startChrome(CHROME, { profilePrefix: 'bt-liquid-chrome-' });
  let ws;
  try {
    for (let i = 0; i < 100 && !ws; i++) { try { const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((x) => x.type === 'page'); if (t) ws = new WebSocket(t.webSocketDebuggerUrl); } catch { /* starting */ } await sleep(200); }
    if (ws.readyState !== 1) await new Promise((r) => ws.addEventListener('open', r));
    let id = 0; const pend = new Map();
    ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
    const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    await send('Page.enable'); await send('Runtime.enable');
    await send('Network.setExtraHTTPHeaders', { headers: { 'X-Forwarded-For': '10.31.9.78' } });
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    const ev = async (x) => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.result?.value;
    const until = async (x, ms = 15000) => { for (let t = 0; t < ms; t += 100) { const v = await ev(x); if (v) return v; await sleep(100); } return ev(x); };
    await send('Page.navigate', { url: `${base}/demo/mise` }); await sleep(800);
    assert.equal(await ev(`fetch('/api/demo/start',{method:'POST',headers:{'X-BT':'1','Content-Type':'application/json'},body:JSON.stringify({role:'employee',demo:'mise'})}).then(r=>r.status)`), 200);
    await ev(`sessionStorage.setItem('bt-demo-tab','1')`);
    // the gin page: the cards' layout boxes don't clip, and the taste chips are capsules with a rim
    await send('Page.navigate', { url: `${base}/spirit/gin` });
    assert.ok(await until(`!!document.querySelector('[data-name="Taste"].glass')`), 'the Taste card');
    const clipped = await ev(`[...document.querySelectorAll('.glass')].flatMap(g=>{const out=[];let e=g.parentElement;for(let i=0;i<3&&e&&e.classList.contains('fn');i++,e=e.parentElement){const cs=getComputedStyle(e);if(cs.overflow==='hidden'&&!/border-radius|background/.test(e.getAttribute('style')||'')&&!e.classList.contains('carousel'))out.push(e.getAttribute('data-name'))}return out})`);
    assert.deepEqual(clipped, [], 'no plain layout box clips the glass inside it');
    const chip = await ev(`(()=>{const c=document.querySelector('[data-name^="Pill · "].glass.gl-chip');const cs=getComputedStyle(c);return [cs.borderRadius, /inset/.test(cs.boxShadow), /0px 6px 16px -6px/.test(cs.boxShadow)]})()`);
    assert.deepEqual(chip, ['999px', true, true], 'a capsule with a rim and its own lift');
    // the Martini's riffs: Vesper (linked) has the room above its divider that Gibson (plain) has
    await send('Page.navigate', { url: `${base}/classic/martini` });
    assert.ok(await until(`!!document.querySelector('[data-name="Riff · Vesper"]')`), 'the Martini riffs');
    const pads = await ev(`['Riff · Gibson','Riff · Vesper'].map(n=>getComputedStyle(document.querySelector('[data-name="'+n+'"]')).paddingBottom)`);
    assert.equal(pads[0], pads[1], 'Gibson and Vesper share their bottom padding');
    // on a phone the service timeline swipes at its drawn size: round 34 px steps, nothing outside the card
    await send('Emulation.setDeviceMetricsOverride', { width: 402, height: 874, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: `${base}/steps-of-service` });
    assert.ok(await until(`!!document.querySelector('[data-name="Service timeline"] .swipe-x [data-name="Node 1"]')`), 'the timeline');
    const tl = await ev(`(()=>{const s=document.querySelector('[data-name="Service timeline"] .swipe-x');const n=s.querySelector('[data-name="Node 1"]').getBoundingClientRect();const card=s.closest('.glass').getBoundingClientRect();const line=s.querySelector('[data-name="Line"]').getBoundingClientRect();return [Math.round(n.width),Math.round(n.height),s.scrollWidth>=1024,s.getBoundingClientRect().right<=card.right]})()`);
    assert.deepEqual(tl, [34, 34, true, true], 'round steps, full width to swipe, inside the card');
  } finally {
    try { ws?.close(); } catch { /* gone */ }
    proc.kill(); server.kill();
  }
});
