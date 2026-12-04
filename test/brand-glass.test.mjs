// Liquid glass and light / dark for every look (Dec 4, 2026; Tommy: "we also need to give the liquid glass look to the
// custom brands", "switch option would be nice and a light and dark mode button would be good too"), and one heading scale
// per custom look (Tommy, on The Baldwin's admin Home: "can you fix header h1 h2 h3 etc sizing"). The Baldwin, Testa Barra,
// J.Baldwin's and website-made looks wear the Mise liquid-glass recipe in their own paint, unless the company turns it off in
// Your Look (then each look is exactly as it was); every look has the light / dark button, its choice kept per look; Mise
// stays as it is.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const T = await import('../src/lib/theme.ts');
const { blankSpec } = await import('../src/lib/lookspec.ts').catch(() => ({}));
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const CUSTOM = ['baldwin', 'testabarra', 'jbaldwins'];
const all = (n, f, out = []) => { if (f(n)) out.push(n); (n.c || []).forEach((c) => all(c, f, out)); return out; };
const lum = (hex) => { const n = parseInt(hex.slice(1, 7), 16); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const over = (fg, bg, o) => '#' + [1, 3, 5].map((i) => Math.round(o * parseInt(fg.slice(i, i + 2), 16) + (1 - o) * parseInt(bg.slice(i, i + 2), 16)).toString(16).padStart(2, '0')).join('').toUpperCase();
const txt = (s, o = {}) => ({ t: 'T', n: s, s, ff: 'Archivo', fs: 'Regular', z: 16, w: 200, h: 20, f: [{ c: '#1E1C1A' }], ...o });
const card = (c) => ({ t: 'F', n: 'Card', w: 340, h: 200, r: 12, f: [{ c: '#FBF9F5' }], c });
const page = (name, c) => ({ id: 'x', name, bg: '#F2EEE7', main: { t: 'F', n: 'Main', w: 1176, h: 900, lm: 'V', c } });
const sample = () => page('Some page', [
  { t: 'F', n: 'Hero', w: 1080, h: 500, f: [{ c: '#1E1C1A' }], c: [{ t: 'R', n: 'Hero photo', w: 400, h: 500, f: [{ img: '/x.jpg' }] }, txt('ON OUR MENU', { ff: 'Pinyon Script', z: 32, f: [{ c: '#C49A6C' }] }), txt('SEARED SALMON', { fs: 'ExtraBold', z: 52, f: [{ c: '#F2EEE7' }] })] },
  card([txt('THE SELLING LINE', { fs: 'ExtraBold', z: 24 }), txt('Crispy skin.', { f: [{ c: '#5E574F' }] }), { t: 'F', n: 'Button · Sign Off', w: 180, h: 44, r: 10, f: [{ c: '#C49A6C' }], c: [txt('Sign Off', { fs: 'Bold' })] }]),
  { t: 'F', n: 'Panel', w: 800, h: 200, r: 16, f: [{ c: '#1E1C1A' }], c: [txt('GOOD TO KNOW', { fs: 'ExtraBold', z: 22, f: [{ c: '#F2EEE7' }] }), txt('Body on the panel', { f: [{ c: '#E2DACF' }] })] },
]);
const strip = (x) => JSON.parse(JSON.stringify(x));

test('glass off: every custom look is drawn exactly as its own paint (only the heading scale), with no glass anywhere', () => {
  T.setLookGlass(false);
  try {
    for (const id of CUSTOM) {
      const th = T.lookTheme(id);
      assert.equal(th.glass, undefined, id); assert.equal(th.primary, undefined, id); assert.ok(!th.dark, id);
      assert.deepEqual(th.colors, T.THEMES[id].colors, id + ': its colours');
      assert.deepEqual(strip(T.themePage(sample(), th)), strip(T.themePage(sample(), T.headed(id, T.THEMES[id]))), id + ': the page, as its own paint');
      const v = T.themeVars(th);
      for (const k of Object.keys(v)) assert.ok(!k.startsWith('--lg-') && !k.startsWith('--glass-'), `${id}: no glass variable ${k}`);
      assert.deepEqual(all(T.themePage(sample(), th).main, (n) => !!n.gl), [], id + ': nothing marked glass');
    }
  } finally { T.setLookGlass(true); }
});

test('glass on (the default): the look’s own paint under liquid glass; its main button keeps its colour with a readable label', () => {
  assert.equal(T.lookGlass(), true, 'on by default');
  for (const id of CUSTOM) {
    const th = T.lookTheme(id);
    assert.ok(th.glass?.own, id); assert.equal(th.glass.tint, T.color(T.THEMES[id], 'card'), id + ': tinted from its card');
    assert.deepEqual(th.type.body, T.THEMES[id].type.body, id + ': its own faces'); assert.equal(th.drawnLogo?.src, T.THEMES[id].drawnLogo?.src, id + ': its own logo');
    assert.ok(ratio(th.primary.fill, th.primary.ink) >= 4.5, `${id}: main button ${th.primary.ink} on ${th.primary.fill}`);
    const out = T.themePage(sample(), th).main;
    assert.ok(all(out, (n) => n.gl === 1).length >= 1, id + ': glass cards');
    assert.ok(all(out, (n) => n.gl === 5 && n.r === 999).length >= 1, id + ': the main button, a capsule in its own colour');
    assert.equal(all(out, (n) => n.n === 'Hero')[0].f[0].c, T.color(T.THEMES[id], 'inverse'), id + ': the photo moment stays its dark panel');
    const v = T.themeVars(th); for (const k of ['--lg-tint', '--lg-fill', '--lg-glow-a', '--lg-glow-b', '--lg-panel']) assert.ok(v[k], `${id} ${k}`);
  }
  assert.equal(T.THEMES.baldwin.primary, undefined); assert.equal(T.THEMES.baldwin.glass, undefined, 'the hand-built entries never change');
  assert.equal(T.lookTheme('baldwin').primary.fill, '#C49A6C', 'The Baldwin: copper (Idea 54, espresso label 6.6:1)');
  // the sidebar keeps the look's own dark panel
  const side = T.themeSidebar({ t: 'F', n: 'Sidebar', w: 264, h: 900, f: [{ c: '#1E1C1A' }], c: [txt('Home', { f: [{ c: '#F2EEE7' }] })] }, T.lookTheme('baldwin'));
  assert.equal(side.f[0].c, '#1E1C1A'); assert.equal(side.gl, undefined);
});

test('dark: every custom look has a dark paint; body 4.5:1, large and UI 3:1, on its page, its cards and its glass', () => {
  const looks = CUSTOM.map((id) => [id, T.THEMES[id]]);
  const spec = { v: 1, name: 'Larkspur Kitchen', colors: { page: '#EEF1EC', card: '#F8FAF6', ink: '#17211D', muted: '#4A5751', line: '#C9D2CC', panel: '#1E3A33', onPanel: '#EEF1EC', label: '#A9BDB4', accentDark: '#D9B26A', onAccentDark: '#17211D', accentLight: '#2E6B5B', onAccentLight: '#FFFFFF' },
    fonts: { heading: 'Playfair Display', accent: 'Playfair Display', body: 'Work Sans', headingCase: 'title' }, logo: {} };
  looks.push(['look-77', T.themeFromSpec('look-77', spec)]);
  for (const [id, base] of looks) for (const glass of [true, false]) {
    const lit = glass ? T.liquidOf(T.headed(id, base)) : T.headed(id, base);
    const D = T.darkOf(lit), c = (r, i = 0) => T.color(D, r, i);
    assert.ok(D.dark && D.lit === lit, id);
    assert.ok(lum(c('page')) <= 0.03, `${id}: a dark page`);
    const surfaces = [['page', c('page')], ['card', c('card')], ...(glass ? [['glass', over('#FFFFFF', c('page'), D.glass.fill)]] : [])];
    for (const [where, bg] of surfaces) {
      for (const [what, fg, min] of [['ink', c('ink'), 4.5], ['muted', c('inkMuted'), 4.5], ['muted 2', c('inkMuted', 1), 4.5], ['accent text', c('accentText'), 4.5], ['focus ring', c('focus'), 3]])
        assert.ok(ratio(fg, bg) >= min, `${id}${glass ? ' glass' : ''}: ${what} on ${where} ${fg}/${bg} = ${ratio(fg, bg).toFixed(2)}`);
    }
    assert.ok(ratio(c('onInverse'), c('inverse')) >= 4.5, id + ': type on its panel');
    assert.ok(ratio(c('onButton'), c('button')) >= 4.5, id + ': its button');
    assert.equal(c('danger'), T.color(base, 'danger'), id + ': allergens keep their deep red');
    // the light page, darkened: no drawn type ends up under 4.5:1 on what it sits on
    const out = T.themePage(sample(), D).main;
    const bad = [];
    (function walk(n, under) {
      const f = (n.f || []).find((x) => x.c && /^#[0-9a-f]{6}$/i.test(x.c));
      const here = n.t !== 'T' && f ? (f.o !== undefined && f.o < 1 ? over(f.c, under, f.o) : f.c) : under;
      if (n.t === 'T' && n.f?.[0]?.c && ratio(n.f[0].c, under) < 4.5) bad.push(`${n.s} ${n.f[0].c} on ${under}`);
      (n.c || []).forEach((x) => walk(x, here));
    })(out, c('page'));
    assert.deepEqual(bad, [], id + (glass ? ' glass' : ''));
  }
});

test('the light / dark choice is per look and per device; Mise’s stays Mise’s; the toggle is in every look', () => {
  assert.equal(T.modeKey('mise'), 'mise-theme'); assert.equal(T.modeKey('baldwin'), 'look-theme:baldwin'); assert.equal(T.modeKey('look-12'), 'look-theme:look-12');
  assert.equal(T.lookMode('baldwin'), 'light', 'light by default');
  T.setLookMode('dark', 'baldwin');
  try {
    assert.ok(T.lookTheme('baldwin').dark); assert.equal(T.lookTheme('mise'), T.THEMES.mise, 'Mise is untouched');
    assert.ok(!T.lookTheme('testabarra').dark, 'each look its own');
    assert.equal(T.color(T.lookTheme('baldwin'), 'page'), '#1E1C1A', 'The Baldwin’s dark page is its espresso (Tommy)');
  } finally { T.setLookMode('light', 'baldwin'); }
  const toggle = read('src/components/ThemeToggle.tsx');
  assert.doesNotMatch(toggle, /currentBrand\(\) !== 'mise'/, 'no Mise-only gate');
  const init = read('public/theme-init.js');
  assert.match(init, /look-theme:/); assert.match(init, /look-dark/); assert.match(init, /look-glass/);
});

test('one heading scale per custom look: the same role the same size everywhere; the page title brought down for heavy capitals', () => {
  for (const id of CUSTOM) {
    const H = T.lookTheme(id).heads;
    assert.ok(H, id);
    for (const k of ['pt', 'ct', 'sh', 'ch']) assert.ok(H[k][0] >= H[k][1], `${id} ${k}: phones never bigger`);
    assert.ok(H.pt[0] > H.ct[0] && H.ct[0] > H.sh[0] && H.sh[0] > H.ch[0], id + ': a scale, biggest first');
    const out = T.themePage(sample(), T.lookTheme(id)).main;
    assert.equal(all(out, (n) => n.hd === 1)[0].z <= H.pt[0], true, id + ': the page title at most the role size');
    assert.equal(all(out, (n) => n.hr === 1).length, 1, id);
    assert.ok(all(out, (n) => n.sx === 1).length === 1, id + ': the script line with the title');
  }
  assert.ok(T.HEADS.baldwin.pt[0] < 60, 'The Baldwin’s capitals read bigger than Mise’s italic: under Mise’s 60');
  assert.equal(T.lookTheme('mise').heads, undefined, 'Mise keeps its own sizes');
  const css = read('src/styles.css');
  assert.match(css, /html:not\(\.brand-mise\) :is\(\.mp-head h1, \.mg-head h1[^{]*\{[^}]*font-size: var\(--h-pt\) !important/, 'the coded page titles');
  assert.match(css, /html:not\(\.brand-mise\) :is\(\.mh-band-head h2, \.mh-team-head h2, \.mh-certs h2[^{]*\{[^}]*font-size: var\(--h-ch\) !important/, 'the admin Home’s card titles, one size');
});

test('the CSS for every other look never reaches Mise; reduced transparency is solid; Your Look has the switch', () => {
  const css = read('src/styles.css');
  const from = css.indexOf('/* ══ Dec 4: liquid glass and light / dark for every look');
  assert.ok(from > 0);
  const rules = css.slice(from).replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{/g, '').split('}').map((r) => r.split('{')).filter((r) => r.length === 2 && r[0].trim());
  const split = (sel) => { const out = []; let d = 0, cur = ''; for (const ch of sel) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && !d) { out.push(cur); cur = ''; } else cur += ch; } return [...out, cur]; };
  // (and the phone top bar's fix for every look, Mise included: .mobile-bar / .mobile-tools / .mobile-brand)
  for (const [sel] of rules) for (const one of split(sel)) assert.match(one.trim(), /^(\.look-glass|\.look-dark|html:not\(\.brand-mise\)|\.yl-|\.yl\b|\.mobile-(bar|tools|brand)\b)/, one.trim().slice(0, 90));
  assert.match(css, /@media \(prefers-reduced-transparency: reduce\) \{\s*\.look-glass \{ --lg-glass: var\(--c-card\)/);
  const yl = read('src/admin/yourlook.tsx');
  assert.match(yl, /role="switch" aria-checked=\{on\}/); assert.match(yl, /Liquid Glass/); assert.match(yl, /\/api\/your-look\/glass/);
  assert.match(read('server/db.mjs'), /look_glass INTEGER NOT NULL DEFAULT 1/, 'on by default');
});

test('phone top bar (every look): with the DEMO tag, Edit is its round pen and the logo capsule never crosses the tools', () => {
  const css = read('src/styles.css');
  assert.match(css, /\.mobile-bar:has\(\.mobile-brand\.has-pill\) \.em-toggle span \{ display: none; \}/);
  assert.match(css, /\.mobile-tools \{ flex: none; \}/);
  assert.match(css, /\.mobile-brand \.look-logo \{ width: var\(--lw, auto\); max-width: 100%;/);
  assert.match(read('src/components/LookLogo.tsx'), /'--lw'/, 'the logo knows its width, so it scales down evenly');
  assert.match(read('src/edit/EditModeBar.tsx'), /aria-label=\{on \? 'Turn off Edit Mode' : 'Turn on Edit Mode'\}/, 'the pen keeps its name');
  assert.match(css, /html:not\(\.brand-mise\) \.side \[data-name="Count"\] \{[^}]*height: 22px !important/, 'one count capsule in the custom looks too');
});
