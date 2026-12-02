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
  assert.deepEqual([M.type.pageTitle.ff, M.type.pageTitle.fs, M.type.pageTitle.z, M.type.pageTitle.ls], ['Geist', 'Medium', 60, '-3%']);
  assert.deepEqual([M.type.cardTitle.z, M.type.sectionHeading.z, M.type.cardHeading.z], [30, 24, 19]);
  assert.deepEqual([M.type.label.ff, M.type.label.fs, M.type.label.ls], ['Geist Mono', 'Medium', '12%']);
  assert.equal(M.type.body.ff, 'Geist'); assert.equal(M.type.accent.ff, 'Reenie Beanie');
  assert.deepEqual([M.moment.ff, M.moment.fs, M.moment.z], ['Instrument Serif', 'Italic', 72]);
  assert.equal(M.numbers.ff, 'Geist Mono');
  assert.ok(M.glass && M.glass.fill >= 0.5 && M.glass.fill <= 0.7, 'glass: white at 50–70 %');
  for (const id of CUSTOM) for (const k of ['glass', 'moment', 'numbers']) assert.equal(T.THEMES[id][k], undefined, `${id}.${k}`);
  const vars = T.themeVars(M);
  assert.equal(vars['--font-moment'], "'Instrument Serif', Georgia, serif"); assert.equal(vars['--glass-fill'], 'rgb(255 255 255 / 0.62)');
  for (const id of CUSTOM) for (const k of ['--font-moment', '--font-numbers', '--glass-fill', '--glass-photo']) assert.equal(T.themeVars(T.THEMES[id])[k], undefined, `${id} ${k}`);
});

test('the moment title: Instrument Serif Italic on a dish, house cocktail, classic, wine, bottle and lesson page; Geist Medium elsewhere', () => {
  const titled = (name) => all(T.themePage(page(name, [txt('SEARED SCALLOPS', { fs: 'ExtraBold', z: 52 })]), M).main, (x) => x.hd === 1)[0];
  for (const name of ['Recipe · Seared Scallops', 'Signature · Smoke Signal', 'Classic · Sidecar', 'Wine List · Caymus', 'Bottle · Green Chartreuse', 'Shelf · Willett Rye']) {
    const t = titled(name); assert.deepEqual([t.ff, t.fs, t.mt], ['Instrument Serif', 'Italic', 1], name);
  }
  for (const name of ['Food Matrix', 'Allergen Guide', 'Wine · Italy · Umbria', 'Spirit · Mezcal']) {
    const t = titled(name); assert.deepEqual([t.ff, t.fs, t.z, t.mt], ['Geist', 'Medium', 60, 2], name);
  }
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
  assert.deepEqual([out[0].gl, out[0].f[0].c, out[0].f[0].o, out[0].r], [1, '#FFFFFF', 0.62, 24], 'a light card: glass, 24 corners');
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

test('the Espresso Glass CSS only applies under the Mise look; the mise-body block is current; dark is prepared, not on', () => {
  const css = read('src/styles.css');
  const block = css.slice(css.indexOf('/* ══ Espresso Glass'));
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
  assert.match(css, /--eg-dark-page: #121011/, 'the dark values are prepared');
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /prefers-color-scheme:\s*dark/, 'dark mode is not switched on');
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
