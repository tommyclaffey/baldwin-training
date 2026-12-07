// Mise colours A2 (Nov 21, Tommy: "A2"; Figma YEaa2NZIPbFqldCyUxrIEi, 09 · Idea Board section 46, exact values on the
// "A2 · for code" card 940:1522): a warm charcoal panel, one solid fig button per screen, a soft fig tint with a fig bar
// on the active nav item, tape blue for "new" and progress. Only the Mise look changes; the Custom Brand looks (The
// Baldwin, Testa Barra, J.Baldwin's) have none of it (their screens were compared pixel for pixel before and after).
// Dec 2 (Espresso Glass): the same mechanisms (one primary per screen, the active nav tint, progress, controls, "new" tags)
// now carry the Espresso Glass values: fig #B0372F with a white label, a 14 % fig pill and no bar, signal #2F6DB0 for
// progress and "new", and the dark panel is the espresso photo moment; dark panels without a photo become light glass.
// The values below were updated to the Dec 2 spec; the Custom Brand checks are unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const T = await import('../src/lib/theme.ts');

const M = T.THEMES.mise;
const CUSTOM = ['baldwin', 'testabarra', 'jbaldwins'];
const c = (role, i = 0) => T.color(M, role, i).toUpperCase();

test('the Mise roles are the Espresso Glass values (Dec 2; were the A2 card’s)', () => {
  assert.equal(c('page'), '#F4F1ED'); assert.equal(c('card'), '#FFFFFF'); // daylight, raised white
  assert.equal(c('ink'), '#151211'); assert.equal(c('inkMuted'), '#6B625A');
  assert.equal(c('inverse'), '#121011', 'the espresso photo moment');
  assert.equal(c('inverseRaised'), '#1E1A18');
  assert.equal(c('onInverse'), '#F5F1EC'); assert.equal(c('onInverseMuted'), '#C9C0B7');
  assert.equal(c('button'), '#FFFFFF', 'other filled buttons: Glass'); assert.equal(c('onButton'), '#151211');
  assert.equal(c('tape'), '#7BA5CB'); assert.equal(c('onTape'), '#151211'); assert.equal(c('new'), '#2F6DB0'); assert.equal(c('onNew'), '#FFFFFF');
  assert.equal(c('focus'), '#2F6DB0'); assert.equal(c('focusBand'), '#FFFFFF');
  assert.equal(c('danger'), '#8E2F24', 'allergens: deep red, apart from the fig');
  assert.deepEqual(M.primary, { fill: '#B0372F', ink: '#FFFFFF', pressed: '#972F28' });
  assert.deepEqual(M.navActive, { tint: '#B0372F', tintO: 0.14, bar: 'transparent' });
  assert.deepEqual(M.progress, { onLight: '#2F6DB0', onDark: '#8FB8E3' });
  assert.equal(M.control, '#151211');
  assert.deepEqual(M.demoPill, { tint: '#B0372F', tintO: 0.14, ink: '#8E2C26', muted: '#6B625A' });
});

// WCAG 2 contrast
const lum = (hex) => { const n = parseInt(hex.slice(1, 7), 16); const ch = (v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * ch((n >> 16) & 255) + 0.7152 * ch((n >> 8) & 255) + 0.0722 * ch(n & 255); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const over = (fg, bg, o) => '#' + [1, 3, 5].map((i) => Math.round(o * parseInt(fg.slice(i, i + 2), 16) + (1 - o) * parseInt(bg.slice(i, i + 2), 16)).toString(16).padStart(2, '0')).join('').toUpperCase();

test('every changed pair passes on glass over the daylight page: body 4.5:1, large text and UI 3:1 (Dec 2)', () => {
  const G = over('#FFFFFF', '#F4F1ED', 0.46); // the glass over the page
  const tint = over(M.navActive.tint, G, M.navActive.tintO);
  const body = [
    ['#151211', G, 'ink on glass'], ['#6B625A', G, 'muted on glass'], ['#6B625A', '#F4F1ED', 'muted on the page'], ['#3D3733', G, 'nav labels'],
    ['#151211', tint, 'the active item’s label on its fig pill'], [M.primary.ink, M.primary.fill, 'the primary button label'], [M.primary.ink, M.primary.pressed, 'pressed'],
    ['#FFFFFF', '#2F6DB0', 'new tags and the unread count'], ['#2F6DB0', G, 'links on glass'], ['#FFFFFF', over('#8E2F24', G, 0.88), 'allergens'],
    [M.demoPill.ink, over(M.demoPill.tint, G, M.demoPill.tintO), 'the DEMO tag'], [M.demoPill.muted, G, 'the demo product name'],
    ['#F5F1EC', '#121011', 'titles on the espresso photo moment'], ['#C9C0B7', '#121011', 'muted on the photo moment'],
  ];
  for (const [fg, bg, what] of body) assert.ok(ratio(fg, bg) >= 4.5, `${what}: ${fg} on ${bg} = ${ratio(fg, bg).toFixed(2)}`);
  const ui = [
    ['#2F6DB0', '#FFFFFF', 'progress on white'], ['#2F6DB0', over('#151211', '#FFFFFF', 0.08), 'progress against its track'], ['#8FB8E3', '#121011', 'progress on the photo moment'],
    [M.primary.fill, '#F4F1ED', 'the fig button on the page'], [M.primary.fill, G, 'the fig button on glass'],
    ['#2F6DB0', '#F4F1ED', 'the focus ring on the page'], ['#2F6DB0', G, 'the focus ring on glass'], ['#8A8179', '#F4F1ED', 'outlines on the page'],
  ];
  for (const [fg, bg, what] of ui) assert.ok(ratio(fg, bg) >= 3, `${what}: ${fg} on ${bg} = ${ratio(fg, bg).toFixed(2)}`);
});

test('the Custom Brand looks have none of it', () => {
  for (const b of CUSTOM) {
    const t = T.THEMES[b];
    for (const k of ['primary', 'navActive', 'progress', 'control', 'sidebarCounts', 'newTags']) assert.equal(t[k], undefined, `${b}.${k}`);
    assert.equal(t.activeNav, 'drawn', b);
    const vars = T.themeVars(t);
    for (const k of ['--c-primary', '--nav-active-tint', '--c-progress', '--c-control', '--c-unread']) assert.equal(vars[k], undefined, `${b} ${k}`);
  }
  const vars = T.themeVars(M);
  assert.equal(vars['--c-primary'], '#B0372F'); assert.equal(vars['--c-inverse'], '#121011'); assert.equal(vars['--nav-active-tint'], 'rgb(176 55 47 / 0.14)');
});

const load = (f) => JSON.parse(fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'));
const all = (n, f, out = []) => { if (f(n)) out.push(n); (n.c || []).forEach((x) => all(x, f, out)); return out; };
const lessonPage = () => ({ id: 'x', name: 'Lesson · Gin styles', bg: '#F2EEE7', main: { t: 'F', n: 'Main', w: 1176, h: 900, lm: 'V', c: [
  { t: 'F', n: 'Player', w: 1080, h: 600, lm: 'H', c: [
    { t: 'F', n: 'Lesson', w: 700, h: 600, lm: 'V', c: [{ t: 'F', n: 'Under the video', w: 700, h: 100, c: [] }] },
    { t: 'F', n: 'Playlist', w: 330, h: 600, lm: 'V', c: [
      { t: 'F', n: 'Button · Next', w: 314, h: 41, r: 10, f: [{ c: '#1E1C1A' }], c: [{ t: 'T', n: 'Next', s: 'Next: Gin at the bar', ff: 'Archivo', fs: 'Bold', z: 14, w: 200, h: 18, f: [{ c: '#F2EEE7' }] }] },
    ] },
  ] },
] } });

test('one main action per drawn page in Mise (Home, a dish, a cocktail, a lesson), painted fig with a white label (Dec 2)', () => {
  const cases = [
    [load('public/content/pages/4-2.json'), 'Button · Continue'], // Home: Your Training's Start Next Quiz
    [load('content/templates/9-2.json'), 'Button · Sign Off'], // a dish: Sign Off This Dish
    [load('content/templates/87-12.json'), 'Button · Open spec'], // a house cocktail: Open the Spec
    [lessonPage(), 'Button · Next'], // a lesson: Next
  ];
  for (const [page, name] of cases) {
    const out = T.themePage(page, M).main;
    const pri = all(out, (n) => n.pri === 1);
    assert.equal(pri.length, 1, `${page.name}: one primary`);
    assert.equal(pri[0].n, name, page.name);
    assert.equal(pri[0].f[0].c, '#B0372F', page.name); assert.equal(pri[0].r, 999, `${page.name}: a capsule`);
    for (const t of all(pri[0], (n) => n.t === 'T')) assert.equal(t.f[0].c, '#FFFFFF', `${page.name}: label`);
    for (const b of CUSTOM) assert.equal(all(T.themePage(page, T.THEMES[b]).main, (n) => n.pri === 1).length, 0, `${b} ${page.name}`);
  }
});

test('Dec 2: a dark button is a Glass button; a dark band without a photo is light glass with ink type (was: Ink / the panel)', () => {
  const main = { t: 'F', n: 'Main', w: 1176, h: 800, lm: 'V', c: [
    { t: 'F', n: 'Button · Pre-Shift Quiz', w: 150, h: 40, r: 12, f: [{ c: '#1E1C1A' }], c: [{ t: 'T', n: 'Quick Quiz', s: 'Quick Quiz', ff: 'Archivo', z: 14, w: 80, h: 18, f: [{ c: '#F2EEE7' }] }] },
    { t: 'F', n: 'Band', w: 1080, h: 300, r: 22, f: [{ c: '#1E1C1A' }], c: [{ t: 'T', n: 'Copy', s: 'Copy', ff: 'Archivo', z: 16, w: 80, h: 18, f: [{ c: '#F2EEE7' }] }] },
  ] };
  const out = T.themePage({ id: 'x', name: 'Some page', bg: '#F2EEE7', main }, M).main;
  assert.deepEqual([out.c[0].f[0].c, out.c[0].f[0].o, out.c[0].gl, out.c[0].r], ['#FFFFFF', 0.46, 2, 999], 'the button: Glass, a capsule');
  assert.equal(out.c[0].c[0].f[0].c, '#151211', 'its label: ink');
  assert.deepEqual([out.c[1].f[0].c, out.c[1].f[0].o, out.c[1].gl], ['#FFFFFF', 0.46, 1], 'the band: glass');
  assert.equal(out.c[1].c[0].f[0].c, '#151211', 'its type: ink');
  for (const b of CUSTOM) { const o = T.themePage({ id: 'x', name: 'Some page', bg: '#F2EEE7', main }, T.THEMES[b]).main; assert.equal(o.c[0].f[0].c, o.c[1].f[0].c, `${b}: both the look’s panel, as drawn`); }
});

test('progress is tape blue and "new" tags are filled tape in Mise; the Custom Brand looks keep the drawn accent and outline', () => {
  const home = load('public/content/pages/4-2.json');
  const out = T.themePage(home, M).main;
  const bar = all(out, (n) => n.n === 'Progress')[0];
  assert.equal(bar.c[0].f[0].c, '#2F6DB0', 'Home’s Your Training bar, on a light card (signal)');
  const tags = all(out, (n) => n.n === 'Tag' && (n.c || []).some((x) => /^NEW\b/.test(x.s || '')));
  assert.ok(tags.length >= 1);
  for (const t of tags) { assert.equal(t.f[0].c, '#2F6DB0'); assert.equal(t.st, undefined); assert.equal(t.c.find((x) => x.t === 'T').f[0].c, '#FFFFFF'); }
  for (const b of CUSTOM) {
    const o = T.themePage(home, T.THEMES[b]).main;
    assert.equal(all(o, (n) => n.n === 'Progress')[0].c[0].f[0].c.toUpperCase(), T.color(T.THEMES[b], 'accentOnLight').toUpperCase(), b);
    assert.ok(all(o, (n) => n.n === 'Tag' && !!n.st).length >= 1, `${b}: tags stay outlined`);
  }
});

test('the A2 styles apply only under the Mise look (.brand-mise)', () => {
  const css = fs.readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, '').split('}').map((r) => r.split('{')).filter((r) => r.length === 2);
  const uses = rules.filter(([, body]) => /var\(--(c-primary|c-on-primary|c-primary-pressed|nav-active-tint|nav-active-bar|c-progress|c-progress-on-dark|c-control|c-unread|c-on-unread)\)/.test(body));
  assert.ok(uses.length >= 8, 'the A2 rules are there');
  // (Dec 4: a custom look under its own glass has the one main action too, in its own button colour: .look-glass)
  for (const [sel] of uses) for (const one of sel.split(/,(?![^(]*\))/)) assert.match(one.trim(), /^\.(brand-mise|look-glass|look-dark) /, one.trim());
});
