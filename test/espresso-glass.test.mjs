// Espresso Glass (Dec 2, 2026; Tommy: "yes that is what i was looking for", "Do it.", "build"; spec in the vault, "(C) Mise —
// Brand System · Espresso Glass (Dec 2 2026)"; Figma YEaa2NZIPbFqldCyUxrIEi brand guide 1111:155, components 1108:127).
// The Mise look only: light first, frosted glass surfaces, Geist / Geist Mono / Instrument Serif Italic for the moment
// title, fig for the one main action, signal for progress and links, glassy deep red allergens (Tommy, Dec 2), a floating
// tab bar on phones. The Custom Brand looks and website-made looks get none of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const T = await import('../src/lib/theme.ts');

const M = T.THEMES.mise;
const CUSTOM = ['baldwin', 'testabarra', 'jbaldwins'];
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const all = (n, f, out = []) => { if (f(n)) out.push(n); (n.c || []).forEach((c) => all(c, f, out)); return out; };
const txt = (s, o = {}) => ({ t: 'T', n: s, s, ff: 'Archivo', fs: 'Regular', z: 16, w: 200, h: 20, f: [{ c: '#1E1C1A' }], ...o });
const page = (name, c) => ({ id: 'x', name, bg: '#F2EEE7', main: { t: 'F', n: 'Main', w: 1176, h: 900, lm: 'V', c } });

test('the Mise look has the Espresso Glass type and glass; no other look does', () => {
  assert.deepEqual([M.type.pageTitle.ff, M.type.pageTitle.fs, M.type.pageTitle.z, M.type.pageTitle.ls], ['Instrument Serif', 'Italic', 72, '-1%'], 'page titles: the one serif (Tommy, Dec 2)');
  assert.deepEqual([M.type.cardTitle.z, M.type.sectionHeading.z, M.type.cardHeading.z], [30, 24, 19]);
  assert.deepEqual([M.type.label.ff, M.type.label.fs, M.type.label.ls], ['Geist Mono', 'Medium', '12%']);
  assert.equal(M.type.body.ff, 'Geist'); assert.equal(M.type.accent.ff, 'Reenie Beanie');
  assert.deepEqual([M.moment.ff, M.moment.fs, M.moment.z], ['Instrument Serif', 'Italic', 72]);
  assert.equal(M.numbers.ff, 'Geist Mono');
  assert.ok(M.glass && M.glass.fill >= 0.4 && M.glass.fill <= 0.7, 'glass: white at 40–70 % (Dec 4: 46 %, liquid glass)');
  for (const id of CUSTOM) for (const k of ['glass', 'moment', 'numbers']) assert.equal(T.THEMES[id][k], undefined, `${id}.${k}`);
  const vars = T.themeVars(M);
  assert.equal(vars['--font-moment'], "'Instrument Serif', Georgia, serif"); assert.equal(vars['--glass-fill'], 'rgb(255 255 255 / 0.46)');
  for (const id of CUSTOM) for (const k of ['--font-moment', '--font-numbers', '--glass-fill', '--glass-photo']) assert.equal(T.themeVars(T.THEMES[id])[k], undefined, `${id} ${k}`);
});

test('one serif: Instrument Serif Italic for the moment title (dish, drink, wine, bottle, lesson) and for every page title; nothing else', () => {
  const titled = (name) => all(T.themePage(page(name, [txt('SEARED SCALLOPS', { fs: 'ExtraBold', z: 52 })]), M).main, (x) => x.hd === 1)[0];
  for (const name of ['Recipe · Seared Scallops', 'Signature · Smoke Signal', 'Classic · Sidecar', 'Wine List · Caymus', 'Bottle · Green Chartreuse', 'Shelf · Willett Rye']) {
    const t = titled(name); assert.deepEqual([t.ff, t.fs, t.mt], ['Instrument Serif', 'Italic', 1], name);
  }
  for (const name of ['Food Matrix', 'Allergen Guide', 'Wine · Italy · Umbria', 'Spirit · Mezcal']) {
    const t = titled(name); assert.deepEqual([t.ff, t.fs, t.z, t.mt], ['Instrument Serif', 'Italic', 72, 2], name);
  }
  // no DM Serif Display anywhere in the Mise look: its type roles, its moment face, its CSS
  for (const [role, spec] of Object.entries({ ...M.type, moment: M.moment })) assert.notEqual(spec.ff, 'DM Serif Display', role);
  const out = T.themePage(page('Some page', [txt('A HEADING', { fs: 'ExtraBold', z: 26 }), txt('Body copy'), txt('LABEL', { fs: 'Bold', z: 11 })]), M).main;
  for (const t of all(out, (x) => x.t === 'T')) assert.ok(['Geist', 'Geist Mono'].includes(t.ff), `${t.s}: ${t.ff}`);
  const css = read('src/styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const miseRules = css.split('}').filter((r) => /\.(brand-mise|demo-pick\.mise)\b/.test(r.split('{')[0] || ''));
  for (const r of miseRules) assert.doesNotMatch(r.split('{')[1] || '', /DM Serif Display/, r.split('{')[0].trim());
  assert.ok(miseRules.some((r) => /'Instrument Serif'/.test(r)), 'the coded page titles are Instrument Serif');
  for (const id of CUSTOM) assert.equal(all(T.themePage(page('Recipe · X', [txt('X', { fs: 'ExtraBold', z: 52 })]), T.THEMES[id]).main, (x) => x.hd === 1)[0].mt, undefined, id);
});

test('numbers on their own are Geist Mono: money, prices, counts, times, "5 of 116"', () => {
  const out = T.themePage(page('Some page', ['$36', '14', '3:53 pm', '62%', '5 of 116 quizzes passed', '18 min', 'Seared scallops', 'Week 1'].map((s) => txt(s))), M).main;
  const ff = Object.fromEntries(out.c.map((t) => [t.s, t.ff]));
  for (const s of ['$36', '14', '3:53 pm', '62%', '5 of 116 quizzes passed', '18 min']) assert.equal(ff[s], 'Geist Mono', s);
  for (const s of ['Seared scallops', 'Week 1']) assert.equal(ff[s], 'Geist', s);
  assert.equal(T.themePage(page('Some page', [txt('$36')]), T.THEMES.baldwin).main.c[0].ff, 'Archivo', 'The Baldwin keeps its numbers');
});

test('glass: light cards and dark bands without a photo become glass; a photo hero stays dark with light type', () => {
  const main = [
    { t: 'F', n: 'Card', w: 500, h: 200, r: 14, lm: 'V', f: [{ c: '#FBF9F5' }], c: [txt('Sections', { fs: 'ExtraBold', z: 20 })] },
    { t: 'F', n: 'Selling line', w: 1080, h: 120, r: 18, lm: 'V', f: [{ c: '#1E1C1A' }], c: [txt('THE SELLING LINE', { fs: 'Bold', z: 11, f: [{ c: '#C49A6C' }] }), txt('Sea scallops…', { f: [{ c: '#F2EEE7' }] })] },
    { t: 'F', n: 'Hero · Tonight', w: 1080, h: 420, r: 22, lm: 'H', f: [{ c: '#1E1C1A' }], c: [
      { t: 'F', n: 'Copy', w: 500, h: 420, lm: 'V', c: [txt('Half Chicken', { f: [{ c: '#F2EEE7' }] })] },
      { t: 'R', n: 'Photo', w: 580, h: 420, f: [{ img: '/img/x.jpg', m: 'FILL' }] }] },
  ];
  const out = T.themePage(page('Home', main), M).main.c;
  assert.deepEqual([out[0].gl, out[0].f[0].c, out[0].f[0].o, out[0].r], [1, '#FFFFFF', 0.46, 24], 'a light card: glass, 24 corners');
  assert.deepEqual([out[1].gl, out[1].f[0].c], [1, '#FFFFFF'], 'a dark band without a photo: glass');
  assert.equal(out[1].c[0].f[0].c, '#6B625A', 'its small capitals label: muted'); assert.equal(out[1].c[1].f[0].c, '#151211', 'its type: ink');
  assert.equal(out[2].gl, undefined, 'the photo hero: not glass'); assert.equal(out[2].f[0].c, '#121011', 'espresso');
  assert.equal(out[2].c[0].c[0].f[0].c, '#F5F1EC', 'light type on it');
  for (const id of CUSTOM) assert.equal(all(T.themePage(page('Home', main), T.THEMES[id]).main, (x) => !!x.gl).length, 0, `${id}: no glass`);
});

test('allergens (Tommy, Dec 2: "always clearly visible", "Do a glassy red"): deep red #8E2F24 pills, white capitals, never fig', () => {
  const pill = (s) => ({ t: 'F', n: 'Tag · ' + s, w: 70, h: 20, r: 10, lm: 'H', f: [{ c: '#8E2F24' }], c: [txt(s, { fs: 'Bold', z: 10, f: [{ c: '#FFFFFF' }] })] });
  const out = T.themePage(page('Recipe · Seared Scallops', [pill('Shellfish'), pill('DAIRY')]), M).main.c;
  for (const p of out) {
    assert.deepEqual([p.gl, p.r, p.f[0].c, p.f[0].o], [4, 999, '#8E2F24', 0.88], p.n);
    const t = p.c[0]; assert.deepEqual([t.s, t.ff, t.fs, t.z, t.f[0].c], [t.s.toUpperCase(), 'Geist', 'SemiBold', 11, '#FFFFFF'], p.n);
  }
  assert.notEqual(T.color(M, 'danger'), M.primary.fill, 'allergens are not the action colour');
  const css = read('src/styles.css');
  assert.match(css, /\.brand-mise :is\(\.gl-allergen, \.ed-chip\.on\) \{\s*background-color: rgba\(142, 47, 36, \.88\)/);
  assert.match(css, /prefers-reduced-transparency: reduce\) \{\s*\.brand-mise :is\(\.gl-allergen, \.ed-chip\.on\) \{ background-color: #8E2F24/);
  const b = T.themePage(page('Recipe · Seared Scallops', [pill('Shellfish')]), T.THEMES.baldwin).main.c[0];
  assert.deepEqual([b.gl, b.r, b.c[0].s], [undefined, 10, 'Shellfish'], 'The Baldwin’s allergens as drawn');
});

test('the Espresso Glass CSS only applies under the Mise look; the generated blocks are current; dark is a choice, not the phone setting', () => {
  const css = read('src/styles.css');
  const block = css.slice(css.indexOf('/* ══ Espresso Glass'), css.indexOf('/* ══ Dec 4: liquid glass and light / dark for every look')); // (every other look's glass follows: test/brand-glass.test.mjs)
  assert.ok(block.length > 2000);
  const rules = block.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{/g, '').split('}').map((r) => r.split('{')).filter((r) => r.length === 2 && r[0].trim());
  // split a selector list on its top-level commas (not those inside :is(…) / :not(…))
  const split = (sel) => { const out = []; let d = 0, cur = ''; for (const ch of sel) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && !d) { out.push(cur); cur = ''; } else cur += ch; } return [...out, cur]; };
  for (const [sel] of rules) for (const one of split(sel)) {
    const s = one.trim();
    assert.ok(/^(\.brand-mise\b|\.demo-pick\.mise\b)/.test(s) || s === '.tabbar', s);
  }
  assert.match(block, /^\.tabbar \{ display: none; \}/m, 'the tab bar is hidden unless the Mise look shows it');
  execFileSync(process.execPath, ['scripts/mise-body-css.mjs', '--check'], { cwd: new URL('..', import.meta.url).pathname });
  assert.match(css, /@media \(prefers-reduced-transparency: reduce\)/);
  assert.match(css, /\.brand-mise\.mise-dark \{\s*color-scheme: dark;\s*--eg-page: #121011;/, 'the dark values');
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /prefers-color-scheme:\s*dark/, 'dark is the person’s choice (the toggle), not the phone setting');
  assert.match(read('index.html'), /family=Geist:wght@400;500;600;700&family=Geist\+Mono:wght@400;500&family=Instrument\+Serif:ital@0;1/);
});

test('the phone tab bar: Mise only, five places, Team Chat with its count', () => {
  const src = read('src/components/TabBar.tsx');
  assert.match(src, /currentBrand\(\) === 'mise'/);
  for (const [label, to] of [['Home', '/'], ['Book', '/food-matrix'], ['Academy', '/my-path'], ['Team Chat', '/team-chat'], ['Tips', '/tips']]) assert.ok(src.includes(`label: '${label}', to: '${to}'`), label);
  assert.match(src, /tab-count/);
  assert.match(read('src/App.tsx'), /<TabBar \/>/);
  assert.match(read('src/styles.css'), /\.brand-mise body\.has-tabbar \.content \{ padding-bottom: var\(--tb\); \}/, 'the page leaves room for it');
});

/* ── Dark mode (Dec 2, Tommy: "a dark mode / light mode option, maybe a button") ── */
const D = T.MISE_DARK;
const lum = (hex) => { const n = parseInt(hex.slice(1, 7), 16); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const over = (fg, bg, o) => '#' + [1, 3, 5].map((i) => Math.round(o * parseInt(fg.slice(i, i + 2), 16) + (1 - o) * parseInt(bg.slice(i, i + 2), 16)).toString(16).padStart(2, '0')).join('').toUpperCase();

test('dark: the spec’s Dark values, a mode kept per device and per look', () => {
  const c = (r) => T.color(D, r).toUpperCase();
  assert.deepEqual([c('page'), c('card'), c('ink'), c('inkMuted'), c('accentText')], ['#121011', '#1E1A18', '#F5F1EC', '#A79E95', '#8FB8E3']);
  assert.deepEqual(D.primary, { fill: '#C2453C', ink: '#FFFFFF', pressed: '#A63A32' }, 'fig as a fill, white label');
  assert.equal(c('danger'), '#8E2F24', 'allergens stay the deep red');
  assert.equal(D.glass.fill, 0.08); assert.ok(D.glass.photo <= 0.16);
  assert.equal(D.logo.src, T.MISE_ON_DARK); assert.equal(D.mark.src, T.MISE_ON_DARK);
  assert.equal(T.themeVars(D)['--c-page'], '#121011'); assert.equal(T.themeVars(D)['--glass-fill'], 'rgb(255 255 255 / 0.08)');
  assert.equal(T.miseMode(), 'light', 'light by default');
  T.setMiseMode('dark');
  try {
    assert.equal(T.lookTheme('mise'), D);
    for (const id of CUSTOM) { assert.ok(!T.lookTheme(id).dark, `${id}: Mise's choice is Mise's (each look keeps its own, Dec 4)`); assert.equal(T.color(T.lookTheme(id), 'page'), T.color(T.THEMES[id], 'page')); }
  } finally { T.setMiseMode('light'); }
  assert.equal(T.lookTheme('mise'), M);
  // body 4.5:1 / UI 3:1 on the dark glass over the espresso page
  const G = over('#FFFFFF', '#121011', D.glass.fill);
  for (const [fg, bg, what] of [['#F5F1EC', G, 'ink on glass'], ['#A79E95', G, 'muted on glass'], ['#A79E95', '#121011', 'muted on the page'], ['#8FB8E3', G, 'links on glass'],
    ['#FFFFFF', '#C2453C', 'the fig button label'], ['#121011', '#8FB8E3', '"new" tags and counts'], ['#FFFFFF', over('#8E2F24', G, 0.88), 'allergens'], ['#C9C0B7', over('#FFFFFF', G, 0.12), 'muted on a raised glass card'], ['#F08C82', G, 'fig as text']])
    assert.ok(ratio(fg, bg) >= 4.5, `${what}: ${fg} on ${bg} = ${ratio(fg, bg).toFixed(2)}`);
  for (const [fg, bg, what] of [['#C2453C', '#121011', 'the fig button on the page'], ['#8FB8E3', '#121011', 'progress'], ['#8FB8E3', G, 'the focus ring']])
    assert.ok(ratio(fg, bg) >= 3, `${what}: ${ratio(fg, bg).toFixed(2)}`);
});

test('dark: a drawn page is the light paint darkened; photo moments and allergens are left as they are; type is chosen by contrast', () => {
  const main = [
    { t: 'F', n: 'Card', w: 500, h: 200, r: 14, lm: 'V', f: [{ c: '#FBF9F5' }], c: [txt('Sections', { fs: 'ExtraBold', z: 20 }), txt('Muted line', { f: [{ c: '#5E574F' }] })] },
    { t: 'F', n: 'Button · Pre-Shift Quiz', w: 150, h: 40, r: 12, f: [{ c: '#1E1C1A' }], c: [txt('Quick Quiz', { f: [{ c: '#F2EEE7' }] })] },
    { t: 'F', n: 'Chip · All', w: 60, h: 28, r: 14, f: [{ c: '#1E1C1A' }], c: [txt('All 14', { z: 12, f: [{ c: '#F2EEE7' }] })] },
    { t: 'F', n: 'Tag · Shellfish', w: 70, h: 20, r: 10, f: [{ c: '#8E2F24' }], c: [txt('SHELLFISH', { fs: 'Bold', z: 10, f: [{ c: '#FFFFFF' }] })] },
    { t: 'F', n: 'Hero · Tonight', w: 1080, h: 420, r: 22, lm: 'H', f: [{ c: '#1E1C1A' }], c: [{ t: 'F', n: 'Copy', w: 500, h: 420, lm: 'V', c: [txt('Half Chicken', { f: [{ c: '#F2EEE7' }] })] }, { t: 'R', n: 'Photo', w: 580, h: 420, f: [{ img: '/img/x.jpg', m: 'FILL' }] }] },
  ];
  const lit = T.themePage(page('Home', main), M).main.c, dk = T.themePage(page('Home', main), D).main.c;
  assert.deepEqual([dk[0].f[0].c, dk[0].f[0].o, dk[0].gl], ['#FFFFFF', 0.08, 1], 'a glass card: white 8 %');
  assert.equal(dk[0].c[0].f[0].c, '#F5F1EC'); assert.equal(dk[0].c[1].f[0].c, '#A79E95');
  assert.deepEqual([dk[1].f[0].o, dk[1].c[0].f[0].c], [0.08, '#F5F1EC'], 'a glass button: light label');
  assert.deepEqual(dk[3], lit[3], 'the allergen pill: unchanged');
  assert.deepEqual(dk[4], lit[4], 'the photo hero: unchanged');
  const side = JSON.parse(read('src/content/sidebar.json'));
  const s = JSON.stringify(T.themeSidebar(side[1], D));
  assert.ok(s.includes(T.MISE_ON_DARK) && !s.includes(T.MISE_ON_LIGHT), 'the sidebar carries the logo for dark backgrounds');
  // the dark surfaces block (shared white surfaces) is current, and no dark colour leaks into another look's CSS
  const css = read('src/styles.css');
  assert.ok(css.includes('/* ── mise-dark-surfaces: generated by scripts/mise-body-css.mjs'));
  for (const line of css.split('\n').filter((l) => /mise-dark/.test(l) && /\{/.test(l))) assert.match(line.trim(), /^(\.brand-mise\.mise-dark\b|@media[^{]*\{ \.brand-mise\.mise-dark\b|\.brand-mise\.mise-dark|@media)/, line.slice(0, 80));
  assert.match(read('index.html'), /<script src="\/theme-init\.js"><\/script>/);
  assert.match(read('public/theme-init.js'), /mise-theme/);
});

/* ── In the browser: the toggle switches, persists across a reload, and exists only in the Mise look ── */
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { startServer, startChrome } from './helpers.mjs';
const root = new URL('..', import.meta.url).pathname;
const CHROME = process.env.CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
const BROWSER = CHROME && fs.existsSync(path.join(root, 'dist/index.html')) ? {} : { skip: 'needs a build (npm run build) and Chrome' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
void spawn;
test('browser: the theme toggle switches Mise to dark, stays dark after a reload; every look keeps its own choice; Mise fetches no DM Serif Display', BROWSER, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bt-dark-'));
  const { server, base } = await startServer({ ...process.env, DATA_DIR: dir, OWNER_EMAIL: 'owner@dark.test', PREP_WEEKLY: 'off' });
  const { proc, port, profile } = await startChrome(CHROME, { profilePrefix: 'bt-dark-chrome-' });
  let ws;
  try {
    for (let i = 0; i < 100 && !ws; i++) { try { const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((x) => x.type === 'page'); if (t) ws = new WebSocket(t.webSocketDebuggerUrl); } catch { /* starting */ } await sleep(200); }
    if (ws.readyState !== 1) await new Promise((r) => ws.addEventListener('open', r));
    let id = 0; const pend = new Map();
    ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
    const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    await send('Page.enable'); await send('Runtime.enable');
    await send('Network.setExtraHTTPHeaders', { headers: { 'X-Forwarded-For': '10.31.9.77' } });
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    const ev = async (x) => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.result?.value;
    const until = async (x, ms = 10000) => { for (let t = 0; t < ms; t += 100) { const v = await ev(x); if (v) return v; await sleep(100); } return ev(x); };
    const demo = async (kind) => {
      await send('Page.navigate', { url: `${base}/demo${kind === 'mise' ? '/mise' : ''}` }); await sleep(800);
      assert.equal(await ev(`fetch('/api/demo/start',{method:'POST',headers:{'X-BT':'1','Content-Type':'application/json'},body:JSON.stringify({role:'employee',demo:'${kind}'})}).then(r=>r.status)`), 200);
      await ev(`sessionStorage.setItem('bt-demo-tab','1')`);
      await send('Page.navigate', { url: `${base}/my-path` });
    };
    await demo('mise');
    assert.ok(await until(`!!document.querySelector('.side .theme-toggle')`), 'the toggle is in the sidebar');
    assert.equal(await ev(`document.documentElement.classList.contains('mise-dark')`), false, 'light by default');
    assert.deepEqual(await ev(`(()=>{const b=document.querySelector('.side .theme-toggle');return [b.getAttribute('aria-pressed'),b.getAttribute('aria-label')]})()`), ['false', 'Switch to dark mode']);
    await ev(`document.querySelector('.side .theme-toggle').click()`);
    assert.ok(await until(`document.documentElement.classList.contains('mise-dark')`), 'dark on');
    assert.equal(await ev(`localStorage.getItem('mise-theme')`), 'dark');
    assert.deepEqual(await ev(`(()=>{const b=document.querySelector('.side .theme-toggle');return [b.getAttribute('aria-pressed'),b.getAttribute('aria-label')]})()`), ['true', 'Switch to light mode']);
    assert.equal(await until(`getComputedStyle(document.body).backgroundColor==='rgb(18, 16, 17)'&&getComputedStyle(document.body).backgroundColor`), 'rgb(18, 16, 17)', 'the espresso page');
    // a reload: dark from the first paint (theme-init.js), before the app runs
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `document.addEventListener('readystatechange',()=>{if(document.readyState==='interactive')window.__darkAtStart=document.documentElement.classList.contains('mise-dark')},{once:true})` });
    await send('Page.reload'); await sleep(1500);
    assert.equal(await ev(`window.__darkAtStart`), true, 'dark before the app runs');
    assert.ok(await until(`document.documentElement.classList.contains('mise-dark') && !!document.querySelector('.side .theme-toggle[aria-pressed="true"]')`), 'still dark after the reload');
    // Mise never fetches DM Serif Display (the shared stylesheet declares it for the other looks' tools)
    assert.equal(await ev(`[...document.fonts].filter(f=>/DM Serif/.test(f.family)).every(f=>f.status==='unloaded')`), true);
    // CI fetches Google Fonts more slowly: wait for the font to finish loading instead of checking once
    await ev(`document.fonts.ready.then(()=>true)`);
    assert.equal(await until(`[...document.fonts].some(f=>/Instrument Serif/.test(f.family)&&f.status==='loaded')`, 20000), true, 'Instrument Serif loads');
    // The Baldwin's demo, with Mise's dark chosen on the device: The Baldwin keeps its own choice (light), and has its own
    // toggle (Dec 4, Tommy: "a light and dark mode button would be good too"), which turns The Baldwin dark, not Mise
    await demo('baldwin');
    assert.ok(await until(`!!document.querySelector('.side')`));
    await sleep(800);
    assert.equal(await ev(`document.documentElement.classList.contains('mise-dark')||document.documentElement.classList.contains('brand-mise')||document.documentElement.classList.contains('look-dark')`), false);
    assert.ok(await ev(`document.querySelectorAll('.theme-toggle').length`) >= 1, 'every look has the toggle');
    await ev(`document.querySelector('.side .theme-toggle').click()`);
    assert.ok(await until(`document.documentElement.classList.contains('look-dark')`), 'The Baldwin goes dark');
    assert.equal(await ev(`[localStorage.getItem('look-theme:baldwin'), localStorage.getItem('mise-theme')].join()`), 'dark,dark');
  } finally {
    try { ws?.close(); } catch { /* gone */ }
    proc.kill(); server.kill();
    fs.rmSync(dir, { recursive: true, force: true }); try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* busy */ }
  }
});
