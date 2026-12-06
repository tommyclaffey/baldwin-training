// The glass audit (Dec 6, 2026). Tommy, on The Baldwin: "please audit the glass for the generic custom-styled accounts,
// there seems to be an issue with the glass being around sections versus objects and some color issues": a lesson's
// "Mark Complete" in cream on light glass, a row of term cards cut flat along the bottom, and one solid copper card in that
// row of glass cards. The audit (~/Coding/mise-captures/gaudit.mjs, every look, light and dark, desktop and phone) found
// the same rows in Mise. Plus: the hourly check asks the real domain (Dec 4's outage hit only www.miseacademy.app).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const T = await import('../src/lib/theme.ts');
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const all = (n, f, out = []) => { if (f(n)) out.push(n); (n.c || []).forEach((c) => all(c, f, out)); return out; };
const one = (n, name) => all(n, (x) => x.n === name)[0];
const lum = (hex) => { const n = parseInt(hex.slice(1, 7), 16); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const over = (fg, bg, o) => '#' + [1, 3, 5].map((i) => Math.round(o * parseInt(fg.slice(i, i + 2), 16) + (1 - o) * parseInt(bg.slice(i, i + 2), 16)).toString(16).padStart(2, '0')).join('');

// a lesson's Key Points, drawn the way the content draws them: The Baldwin's card and copper, one point picked out
const txt = (s, o = {}) => ({ t: 'T', n: s, s, ff: 'Archivo', fs: 'Regular', z: 15, w: 180, h: 20, f: [{ c: '#1E1C1A' }], ...o });
const point = (name, fill) => ({ t: 'F', n: 'Point · ' + name, w: 220, h: 113, r: 14, lm: 'V', f: [{ c: fill }], c: [txt(name, { fs: 'ExtraBold', z: 18 }), txt('a line about it')] });
const lesson = () => ({ id: 'x', name: 'Lesson · Values', bg: '#F2EEE7', main: { t: 'F', n: 'Main', w: 1176, h: 900, lm: 'V', c: [
  { t: 'F', n: 'Key points', w: 716, h: 165, lm: 'V', c: [{ t: 'F', n: 'Carousel · Key points', w: 716, h: 131, lm: 'H', cr: 1, c: [point('GUESTS', '#FBF9F5'), point('EYES', '#FBF9F5'), point('INTEGRITY', '#C49A6C'), point('ENLIGHTENED', '#FBF9F5')] }] }] } });

test('a row of glass is one material: the accent card picked out among glass cards is glass tinted with its accent (every look)', () => {
  for (const id of ['mise', 'baldwin', 'testabarra', 'jbaldwins']) {
    const th = id === 'mise' ? T.THEMES.mise : T.lookTheme(id);
    const out = T.themePage(structuredClone(lesson()), th).main;
    const picked = one(out, 'Point · INTEGRITY'), plain = one(out, 'Point · GUESTS');
    assert.equal(plain.gl, 1, `${id}: a plain point is glass`);
    assert.equal(picked.gl, 6, `${id}: the picked-out point is accent glass, not a solid block`);
    assert.equal(picked.f.length, 1); assert.equal(picked.f[0].o, 0.9, `${id}: its accent at 90 %`);
    assert.ok(picked.r >= 16, `${id}: a glass card's corners`);
    // its type still reads on the accent as tinted over the page (the accent's own pairing, checked over the light page)
    const fill = over(picked.f[0].c, T.color(th, 'page'), 0.9);
    for (const t of all(picked, (x) => x.t === 'T')) assert.ok(ratio(t.f[0].c, fill) >= 4.5, `${id}: "${t.s}" ${t.f[0].c} on ${fill} = ${ratio(t.f[0].c, fill).toFixed(2)}`);
  }
});

test('glass off, the accent card stays exactly as the look paints it', () => {
  T.setLookGlass(false);
  try { const out = T.themePage(structuredClone(lesson()), T.lookTheme('baldwin')).main; assert.equal(one(out, 'Point · INTEGRITY').gl, undefined); }
  finally { T.setLookGlass(true); }
});

test('styles: rows that scroll sideways have room for the shadows on every side; their box no longer clips its label', () => {
  const css = read('src/styles.css');
  for (const look of ['\\.brand-mise', '\\.look-glass']) {
    assert.match(css, new RegExp(look + ' \\.carousel:has\\(> \\.glass\\) \\{ padding: 8px 20px 44px !important; margin: -8px -20px -44px !important;'), look);
    assert.match(css, new RegExp(look + ' \\[data-name="Key points"\\]:has\\(> \\.carousel > \\.glass\\) \\{ overflow: visible !important; \\}'), look);
    assert.match(css, new RegExp(look + ' \\.glass\\.gl-accent \\{ background-image: linear-gradient'), look + ': the accent card’s faint sheen');
  }
  assert.doesNotMatch(css, /\.carousel:has\(> \.glass\) \{ padding-bottom: 18px; margin-bottom: -18px; \}/, 'the old 18 px (it cut a 46 px shadow flat)');
});

test('styles: Mark Complete on a custom look’s glass panel is the look’s ink, not its cream', () => {
  const css = read('src/styles.css');
  assert.match(css, /\.look-glass \.glass \.complete-toggle:not\(\.on\) \{ color: var\(--c-ink\); border-color: var\(--c-ink-muted\); \}/);
  assert.match(css, /\.look-glass \.glass \.complete-toggle:not\(\.on\) \.ct-box \{ border-color: var\(--c-ink-muted\); \}/);
});

test('styles: the coded accent and dark panels in a custom look are glass too; reduced transparency keeps them solid', () => {
  const css = read('src/styles.css');
  // The Baldwin's copper Up Next / New This Week is copper glass; a look painted from roles draws them as its dark panel (glass too)
  assert.match(css, /\.look-glass:not\(\.look-roles\) :is\(\.mp-next, \.mh-certs\) \{\s*background-color: color-mix\(in srgb, var\(--copper\) 90%, transparent\) !important;[^}]*backdrop-filter: var\(--lg-blur\)/);
  assert.match(css, /\.look-glass :is\(\.mh-band, \.quick-check, \.prp-card\.dark, \.mg-card\.dark, \.quiz-progress\), \.look-glass\.look-roles :is\(\.mp-next, \.mh-certs\) \{\s*background-color: rgb\(var\(--lg-panel\) \/ \.92\) !important;/);
  assert.match(css, /\.brand-mise \.glass:not\(\.gl-accent\) \{ background-color: var\(--eg-raised\) !important; \}/, 'Mise, reduced transparency: an accent card keeps its colour');
  assert.match(css, /\.look-glass \.glass:not\(\.gl-accent\) \{ background-color: var\(--c-card\) !important; \}/);
  assert.match(read('src/components/FigmaNode.tsx'), /node\.gl === 6 \? \['gl-accent'\]/);
});

test('ops: the hourly check also asks the real domain, and fails when it doesn’t answer 200', () => {
  const y = read('.github/workflows/ops.yml');
  const health = y.slice(y.indexOf('  health:'), y.indexOf('  backup-and-errors:'));
  assert.match(health, /https:\/\/www\.miseacademy\.app\/api\/health/);
  assert.match(health, /--retry-all-errors/);
  assert.match(health, /\[ "\$code" = "200" \]/);
  assert.doesNotMatch(health.split('The real domain answers')[1], /secrets\./, 'needs no secret');
});

test('a box that holds a row of cards is see-through and its cards are the glass; a card with rows inside stays one glass card', () => {
  const box = (name, kids) => ({ t: 'F', n: name, w: 1080, h: 160, r: 16, lm: 'H', f: [{ c: '#FBF9F5' }], st: '#E4DCCF', c: kids });
  const small = (name) => ({ t: 'F', n: name, w: 280, h: 90, r: 10, lm: 'V', f: [{ c: '#F3EEE6' }], c: [txt(name)] });
  const row = (name) => ({ t: 'F', n: name, w: 1000, h: 48, lm: 'H', c: [txt(name)] });
  const page = { id: 'x', name: 'Beer', bg: '#F2EEE7', main: { t: 'F', n: 'Main', w: 1176, h: 900, lm: 'V', c: [
    box('Also asked for', [txt('NOT BEER, BUT ASKED FOR'), small('Cider'), small('Hard seltzer'), small('Non-alcoholic beer')]),
    box('Pouring a draft', [txt('POURING A DRAFT'), row('Clean, cold glass'), row('Hold it at 45°')]),
  ] } };
  for (const id of ['mise', 'baldwin']) {
    const out = T.themePage(structuredClone(page), id === 'mise' ? T.THEMES.mise : T.lookTheme(id)).main;
    const holder = one(out, 'Also asked for');
    assert.equal(holder.gl, undefined, `${id}: the box around the cards is not glass`);
    assert.ok(!(holder.f || []).length && !holder.st, `${id}: and has no fill or outline of its own`);
    for (const n of ['Cider', 'Hard seltzer', 'Non-alcoholic beer']) assert.equal(one(out, n).gl, 1, `${id}: ${n} is its own glass`);
    assert.equal(one(out, 'Pouring a draft').gl, 1, `${id}: a card of rows stays one glass card`);
  }
});

test('Food Matrix tables (Dec 6): one grid for header and rows, pairing wraps by whole words, phones give allergens and pairing the full width', () => {
  const css = read('src/styles.css');
  assert.match(css, /\[data-name="Section · Food Matrix"\] > :is\(\[data-name="Column headers"\], \[data-name\^="Row · "\]\) \{\s*display: grid !important;/);
  assert.match(css, /\[data-name="Matrix table"\] > :is\(\[data-name="Column headers"\], \[data-name\^="Row · "\]\) \{\s*display: grid !important;/);
  assert.match(css, /\[data-name\^="Pairing"\] \.ftext \{\s*white-space: normal !important; text-wrap: balance;[^}]*word-break: keep-all;/);
  assert.match(css, /> :is\(\[data-name="Allergens"\], \[data-name\^="Pairing"\]\) \{ grid-column: 1 \/ -1 !important;/);
  // they come before the custom looks' block, so they reach every look (Mise included)
  assert.ok(css.indexOf('Dec 6 · Food Matrix tables') < css.indexOf('/* ══ Espresso Glass'), 'before the Mise and custom-look blocks');
});

test('the glass audit’s two left-overs: the quiz sign-off card isn’t clipped; a custom look’s dark Prep step is glass', () => {
  const css = read('src/styles.css');
  assert.match(css, /\.brand-mise \.fn:has\(> \.quiz-progress\) \{ overflow: visible !important; \}/);
  assert.match(css, /\.look-glass \.fn:has\(> \.quiz-progress\) \{ overflow: visible !important; \}/);
  assert.match(css, /\.look-glass \.prp-stepcard\.dark \{\s*background-color: rgb\(var\(--lg-panel\) \/ \.92\) !important;/);
});

test('the hourly check asks the real domain too (Dec 4: only www.miseacademy.app went down)', () => {
  assert.match(read('.github/workflows/ops.yml'), /https:\/\/www\.miseacademy\.app\/api\/health/);
});

test('the glass audit’s dark-mode findings: Your Look’s heading, the edit-mode card, Mise’s behind / late marks', () => {
  const css = read('src/styles.css');
  assert.match(css, /\.look-dark \.yl-head :is\(\.yl-crumbs, \.yl-title\) \{ color: var\(--c-ink\) !important; \}/);
  assert.match(css, /\.look-glass\.look-roles \.em-card-body \{ color: color-mix/);
  assert.match(css, /\.brand-mise\.mise-dark :is\(\.mg-sum-pill\.bad, \.mg-status\.behind, span\.bad\) \{ background-color: rgb\(194 69 60 \/ \.22\) !important;/);
});

test('Home’s row of glass cards: Mise clips it with room for the shadows on desktop; every look bleeds it on phones', () => {
  const css = read('src/styles.css');
  assert.match(css, /\.brand-mise \.fn\[data-name="Cards"\]:has\(> \.glass\) \{ overflow: clip !important; overflow-clip-margin: 36px; \}/);
  for (const look of ['\\.brand-mise', '\\.look-glass']) assert.match(css, new RegExp(look + ' \\.fn\\[data-name="Cards"\\]:has\\(> \\.glass\\) \\{ box-sizing: border-box; width: calc\\(100% \\+ 32px\\) !important;'), look);
});
