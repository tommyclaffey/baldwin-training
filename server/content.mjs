// Assembles a page: either a CMS page (collection template + entry), or a designed page with its lists
// (tables, strips) filled from the CMS.
import { teamCan } from './miseteam.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { addRows } from './editinplace.mjs';
import { bindEdits } from './editmode.mjs';
import { markArchive } from './archive.mjs';
import { chapters, allChapters, levelChapters, chapterBySlug, chapterSlug, chapterPage, guideIndex, progress, markRead, GUIDE, LEVELS, PROGRAMS, chaptersOf, programDef, isProgram, progLevel } from './manual.mjs';
import { certificatesFor } from './certs.mjs';
import { regionPage, regionData } from './region.mjs';
import { canTake, invitationOf, lockedLevelOf } from './invite.mjs';
import { lessonPage, level1Page, level2Page, level2OnLevel1, hubPage, barPage, programHub, sectionsDone, lessonSlug, lessonFile, wholeChapterSlug, HUB, L1, L2 } from './study.mjs';
import { passFor, questionPool } from './quizgen.mjs';
import { clone, cocktailPage, dishPage, photoToCome, find, findAll, byName, startsWith, repeat, setText, texts } from './templates.mjs';
import { classicPage, classicOrder, classicTable } from './classic.mjs';
import { COLLECTIONS, COURSES, SHARED, ALLERGENS, listEntries, getEntry, wineDescription } from './cms.mjs';
import { classify, emptyPage, baldwinTerms, snapshotShelves, genericize, indexText, dropLine, storeLines, storeText } from './generic.mjs';
import { wineKind, wineVideos, learnMore, wineCards, wineFollyLink } from './wine.mjs';
import { fillShelf, fillBeerPage, fillBeerStyle, shelfSearchText } from './shelf.mjs';
import { fillBackBar, bottlePage, SPIRIT_FILLER } from './backbar.mjs';
import { fillSpecs, SPECS_PATH } from './specs.mjs';
import { WINE_FILLER } from './winelist.mjs';
import { fillWinePage, fillWineShelf, wineSearchText, wineEntryPage } from './winelist.mjs';
import { wire, tableRoles, ORDER as ALLERGEN_ORDER } from './interact.mjs';
import { libraryVideos } from './videos.mjs';
import { fillHome } from './home.mjs';
import { fillSample } from './sample.mjs';
import { storeCache, cached, EVERY_STORE } from './cache.mjs';
import { asVariant, isBrgCompany, variantKey, accountOf } from './variant.mjs';
import { demoDish, demoMentions } from './demopairs.mjs';
import { accountFor, accountPage, accountIndex, bookPages } from './account.mjs';
import { ownPage, hasStory, hasFloor } from './ownpages.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const CONTENT = fs.existsSync(path.join(ROOT, 'dist/content/index.json')) ? path.join(ROOT, 'dist/content') : path.join(ROOT, 'public/content');

const baseCache = new Map();
/** A designed page, as this store's account has it (Nov 16, server/account.mjs): the account's own version when its folder
 *  has one (a demo copy: only the restaurant's own pages, never its bookings or offers), the shared template otherwise. */
export function basePage(file) {
  if (!/^[0-9]+-[0-9]+$/.test(file)) return null;
  const own = accountPageFor(file);
  if (own) return clone(own);
  return repoPage(file);
}
function accountPageFor(file) {
  const a = SCOPE.account;
  if (!a) return null;
  const page = accountPage(a.account, file);
  if (!page) return null;
  if (a.demoCopy && !demoReads(a.account, file)) return null;
  return page;
}
/** A demo copy reads its account's own pages (Our Story, Floor Plan) and its versions of the foundation book's pages
 *  (Nov 20: so The Baldwin's demo keeps The Baldwin's service scripts), never its bookings or offers. */
function demoReads(account, file) {
  if (bookPages(account).has(file)) return true;
  const slug = baseIndex().find((x) => x.file === file)?.slug;
  return slug != null && classify(slug) === 'own';
}
/** The shared template from the build (public/content/pages), whoever is reading. */
function repoPage(file) {
  if (!/^[0-9]+-[0-9]+$/.test(file)) return null;
  if (!baseCache.has(file)) {
    const f = path.join(CONTENT, 'pages', file + '.json');
    if (!fs.existsSync(f)) return null;
    baseCache.set(file, JSON.parse(fs.readFileSync(f, 'utf8')));
  }
  return clone(baseCache.get(file));
}
let baseIdx;
export const baseIndex = () => (baseIdx ||= JSON.parse(fs.readFileSync(path.join(CONTENT, 'index.json'), 'utf8')));

const img = (url) => (url ? [{ img: url, m: 'FILL' }] : [{ c: '#2A2724' }]);
/** A dish's sign-off quiz: its course's built-in quiz. */
const quizFor = (course) => (course ? 't:course:' + course : null);

/* ---- glass cards, taken from the designed classic pages ---- */
let glassCards;
function cards() {
  if (!glassCards) {
    glassCards = [];
    for (const e of baseIndex().filter((x) => x.slug.startsWith('classic/'))) {
      // a classic page has one glass card; "Classic · Glass cards" in Figma holds the extra ones (Julep cup, Hurricane…)
      for (const card of findAll(basePage(e.file).main, byName('The glass'))) {
        const names = (find(card, byName('Art'))?.c || []).map((c) => (c.n || '').replace('Glass · ', '').toLowerCase());
        glassCards.push({ slug: e.slug, title: texts(find(card, byName('Top')))[0]?.s || '', names, card });
      }
    }
    glassCards.sort((a, b) => a.names.length - b.names.length);
  }
  return glassCards;
}
/** The names of the glass cards in the design, for the admin form. */
export const glassTitles = () => [...new Set(cards().map((c) => c.title))].sort();
/** Picks the glass card: the page's own card first, then one with that title, then one showing that glass. */
function glassCard(glass, slug) {
  const g = String(glass || '').toLowerCase();
  if (!g) return null;
  const all = cards();
  const hit = all.find((c) => c.slug === slug && c.title.toLowerCase() === g) || all.find((c) => c.title.toLowerCase() === g)
    || all.find((c) => c.names.some((n) => g.startsWith(n) || g.startsWith(n.split(' ')[0])));
  return hit ? hit.card : null;
}

/* ---- parts that look different on other classic pages ---- */
let protos;
function classicProtos() {
  if (protos) return protos;
  const of = basePage('76-2');
  const tiles = find(of.main, byName('Ingredients'))?.c || [];
  const riffs = (find(of.main, byName('Riffs'))?.c || []).filter(startsWith('Riff · '));
  const ws = basePage(baseIndex().find((x) => x.slug === 'classic/whiskey-sour').file).main;
  protos = {
    learnTile: tiles.find((t, i) => i > 0 && find(t, byName('Learn'))), linkedRiff: riffs.find((r) => r.to), plainRiff: riffs.find((r) => !r.to),
    allergyPill: find(ws, (n) => (n.n || '').startsWith('Pill · Contains')), allergyNote: find(ws, byName('Allergen note')),
  };
  return protos;
}

/* ---- Which store a request is for. Assembly is synchronous, so the scope is set around each call. ---- */
let SCOPE = { store: 1, row: null, user: null, generic: false, account: null };
/** Run `fn` for one store: its own entries, and The Baldwin's full book or the shared library. `account`: the account
 *  folder its company reads (server/account.mjs), for its own versions of designed pages. */
export function withStore(row, fn, user = null) {
  const prev = SCOPE;
  SCOPE = { store: row?.id ?? 1, row, user, generic: !!row && !row.book_ready, account: row?.company_id ? accountFor(row.company_id) : null };
  try { return fn(); } finally { SCOPE = prev; }
}
const isGeneric = () => SCOPE.generic;

/* ---- Fig & Fire, the Mise demo (Nov 11, Tommy: "a completely separate demo for Mise itself") ----
 * A made-up restaurant that reads the shared library like any store that isn't The Baldwin, but whose demo has to look
 * finished (no "goes here" pages). So for a Mise-brand demo company:
 *   • Home, the Video Library, the Photo Library and Quizzes are drawn like The Baldwin's, from its own menu, then
 *     The Baldwin's names are written out the same way as on the library pages (genericize);
 *   • Our Story, the Floor Plan and the Sommelier "about" page get Fig & Fire's own words (server/sample.mjs; Nov 11, Tommy:
 *     "make sure both styles have all the same functions and features"), so its book has every page The Baldwin's has;
 *   • the top bar keeps its menu chip (Fig & Fire's own menu name) and the Quick Quiz. */
export const SAMPLE_MENU = 'Fall Menu · 2026';
/** The Baldwin group's own people and places, as they appear in the shared Sommelier pages ("with us at Testa Barra",
 *  "Ask Jeffrey Baldwin"). Jeffrey Ong (the Jungle Bird's creator) stays. */
const GROUP = /\bBaldwin|Testa Barra|\bBRG\b|Macomb|Shelby Twp|Tell Jeffrey|Jeffrey(?! Ong)\b/i;
/** The Court sittings The Baldwin group books (its real dates and seats). Fig & Fire doesn't host any. */
const HOSTED = /\bWe host this\b|\bFeb 2[2-4](–23)?, 2027\b|^Book Feb 2/;
/** Anything of theirs in a layer name or the search text: the group, its bookings, its menu's name. */
const THEIRS = new RegExp([GROUP.source, HOSTED.source, 'We host', 'Opening Menu · Fall 2026', 'Book Feb 2[2-4](–23)?'].join('|'), 'i');
/** The Mise demo's last pass on every page: the group's lines go (a sentence that only names the venue is rewritten), and
 *  layer names that still carry one of The Baldwin's dish or drink names (a template's original) are renamed, so nothing
 *  of The Baldwin's is left in what the browser gets. */
function sampleScrub(db, page) {
  const m = page.main;
  if (!m) return page;
  const ours = [...ordered(db, 'recipe'), ...ordered(db, 'house')].map((e) => e.data.name);
  const terms = baldwinNames(db, ours);
  const any = (v) => THEIRS.test(v) || terms.test(v);
  // The design's "+ Add our next cocktail" slot (a finished demo shows what's there, not a slot for more)
  for (const n of findAll(m, (x) => x.n === 'More coming')) { const p = parentOf(m, n); if (p) p.c = p.c.filter((x) => x !== n); }
  // The top bar's menu chip names Fig & Fire's menu, not The Baldwin's "Opening Menu · Fall 2026"
  for (const chip of findAll(m, (x) => x.n === 'Menu chip')) for (const t of texts(chip)) { setText(t, SAMPLE_MENU); t.n = SAMPLE_MENU; }
  for (const t of findAll(m, (n) => n.t === 'T' && typeof n.s === 'string')) {
    if (/ with us at Testa Barra/.test(t.s)) setText(t, t.s.replace(/ with us at Testa Barra/, ''));
    // The Baldwin group hosts the Court's Levels 1 and 2 (real dates at Testa Barra); Fig & Fire doesn't
    if (/^We host it\b/.test(t.s)) { setText(t, 'Through the Court'); t.n = 'Through the Court'; }
    // The Baldwin's flights ($22 wine flight, $30 sommelier flight) are its own offers
    if (GROUP.test(t.s) || /\bwine flight\b|\bsommelier flight\b/i.test(t.s) || HOSTED.test(t.s)) dropLine(m, t);
  }
  for (const n of findAll(m, (x) => typeof x.n === 'string' && any(x.n))) n.n = n.t === 'T' && n.s && !any(n.s) ? String(n.s).slice(0, 60) : n.n.replace(new RegExp(terms.source, 'g'), 'Dish').replace(new RegExp(THEIRS.source, 'gi'), '').replace(/^[\s·]+|[\s·]+$/g, '').trim() || 'Item';
  return page;
}
/** Is this store the Mise demo restaurant? */
function isSample(db) {
  if (!SCOPE.generic || !SCOPE.row?.company_id) return false;
  if (SCOPE.sample === undefined) {
    const c = db.prepare('SELECT demo, brand FROM companies WHERE id = ?').get(SCOPE.row.company_id);
    SCOPE.sample = !!c?.demo && c.brand === 'mise';
  }
  return SCOPE.sample;
}
/* ---- A store's own menu, loaded (Nov 17: Testa Barra and J.Baldwin's, from their websites) ----
 * A real store that isn't The Baldwin's designed book, once its own dishes are in, reads a full book from its own menu, the
 * way the Fig & Fire demo does: Home with tonight's focus, the Food Matrix, the Allergen Guide, Cocktails, Wine, Back Bar,
 * Quizzes and the Video Library. Its pages that are The Baldwin's own designed content (Our Story, the Floor Plan, the
 * Photo Library's photos) keep the starter "goes here" page until the store has its own. */
const MENU_PAGES = new Set(['', 'quizzes', 'video-library']);
function menuBook(db) {
  if (!SCOPE.generic || isSample(db)) return false;
  if (SCOPE.menu === undefined) SCOPE.menu = listEntries(db, 'recipe', SCOPE.store).length > 0;
  return SCOPE.menu;
}
/** This store's own words (its dishes', drinks', wines', bottles' and beers' names and lines, and its name), so the shared
 *  pages' scrub of The Baldwin's names never takes out one of them (Testa Barra's "BBQ Short Rib – Round", J.Baldwin's
 *  "J.Baldwin's pizza crisps"). A regex of them, longest first; null when the store has none. */
function ownWords(db) {
  const out = new Set([SCOPE.row?.name].filter(Boolean));
  const add = (v) => { for (const x of [].concat(v ?? [])) if (typeof x === 'string' && x.trim().length > 3) out.add(x.trim()); };
  for (const col of ['recipe', 'house', 'wine', 'shelf', 'beer']) {
    for (const e of ordered(db, col)) { const d = e.data; add([d.name, d.description, d.tagline, d.tableLine, d.notes, d.ingredients, (d.build || []).map((b) => b?.ingredient)]); }
  }
  if (out.size <= 1 && !listEntries(db, 'recipe', SCOPE.store).length) return null;
  return new RegExp([...out].sort((a, b) => b.length - a.length).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');
}

export function ordered(db, col) {
  let list = listEntries(db, col, SHARED.has(col) ? null : SCOPE.store);
  // Classics are shared; "On our menu" prices are The Baldwin's.
  if (col === 'classic' && isGeneric()) list = list.map((e) => ({ ...e, data: { ...e.data, menuPrice: '', onMenu: false } }));
  if (col === 'classic') return classicOrder(list);
  const g = COLLECTIONS[col].group;
  if (!g) return list;
  // Nov 17: a store reading its own menu keeps its menu's order of sections (the order they first come in its list), not
  // The Baldwin's (Testa Barra's Small Plates come before its Soups & Salads). The Baldwin and the Fig & Fire demo unchanged.
  const values = (col === 'recipe' || col === 'house') && isGeneric() && !isSample(db) ? [...new Set(list.map((e) => e.data[g.key]))] : g.values;
  return [...values.flatMap((v) => list.filter((e) => e.data[g.key] === v)), ...list.filter((e) => !values.includes(e.data[g.key]))];
}

/** A CMS page, or null if it has no page (e.g. a dish that only lives in the Food Matrix). */
function entryPage(db, e) {
  const c = COLLECTIONS[e.collection];
  if ((c.hasPage && !c.hasPage(e.data)) || !c.template) return null;
  const tpl = basePage(c.template);
  if (e.collection === 'classic' && isGeneric()) e = { ...e, data: { ...e.data, menuPrice: '', onMenu: false } };
  if (e.collection === 'classic') return classicPage(tpl, e, { all: ordered(db, 'classic'), glassCard, protos: classicProtos() });
  if (e.collection === 'house') {
    // The strip shows this drink's own menu section (the Drink Book has 58 drinks).
    const signatures = ordered(db, 'house').filter((x) => x.data.menuSection === e.data.menuSection).map((x) => ({ name: x.data.name, slug: x.slug, photo: x.data.photo }));
    return cocktailPage(tpl, e, { signatures, glassCard, glassShape });
  }
  if (e.collection === 'recipe') return dishPage(tpl, { ...e, quiz: quizFor(e.data.course) }, pairingLinks(db));
  if (e.collection === 'shelf') return bottlePage(tpl, e, { shelf: ordered(db, 'shelf'), house: ordered(db, 'house'), index: baseIndex(), basePage });
  if (e.collection === 'wine') return wineEntryPage(tpl, e, { all: ordered(db, 'wine'), index: baseIndex(), recipes: ordered(db, 'recipe') });
  return null;
}

/** Only show what this person can use (Tommy, Oct 29: "if it's not an account that's supposed to add, don't give them
 *  the option"). Links into the admin go unless the person can open that screen: shared-library screens (classics,
 *  grape and region videos) are for super admins, the rest for managers and owners. Staff see none. */
const MANAGERS = new Set(['manager', 'owner', 'superadmin']);
export function canOpen(user, to) {
  if (!user || !MANAGERS.has(user.role)) return false;
  if (/^\/admin\/(wine-videos|pages\/classic)/.test(to)) return teamCan(user, 'library'); // Nov 16: not Mise's Support
  return true;
}
/* Notes to the team that fills the book in ("Bar lead to add our bottle", "confirm with chef", "Sample spec"). Managers see
 * them; staff don't (Nov 8, Tommy: "Keep adding / to confirm for managers only"). A note is a whole text, or one part of
 * one ("Gin · bar lead to confirm" reads "Gin" to staff). */
const NOTES = [
  /\b(bar lead|lead|chef|managers?)\s+(to|must)\s+(add|confirm|check)\b/i, /\bstill to confirm\b/i, /^to confirm\.?$/i,
  /\bconfirm with (the )?(chef|bar|macomb)/i, /\btap order to confirm\b/i, /\bneed full list from chef\b/i,
  /\b(date|address|locations?|price) to add\b/i, /^address to add$/i,
  /\bsample (data|spec|script|standards|schedule|pour sizes)\b/i, /\bis a sample\b/i, /^sample$/i, /\bfiller spec\b/i,
];
const isNote = (seg) => NOTES.some((r) => r.test(seg.trim()));
/** The text with its note parts taken out: '' when it was all note, null when there was none. */
export function withoutNotes(s) {
  const str = String(s || '');
  const parts = str.split(/(\s·\s|;\s+|\.\s+)/);
  if (!parts.some((p, i) => i % 2 === 0 && isNote(p))) return null;
  let out = '';
  for (let i = 0; i < parts.length; i += 2) if (!isNote(parts[i])) out += parts[i] + (parts[i + 1] || '');
  out = out.trim().replace(/(\s·|;|:|,)$/, '').trim();
  if (out && /[.!?]$/.test(str.trim()) && !/[.!?]$/.test(out)) out += '.';
  return out === str ? null : out;
}
/** Frames in a node's layout flow (not its words). */
const frameKids = (n) => (n.c || []).filter((c) => c.t !== 'T' && !c.abs).length;
function forViewer(page, user) {
  if (!page?.main) return page;
  // Nov 10 (audit): demo managers don't see the team's working notes either; a prospect only sees the finished book.
  const staff = !user || !MANAGERS.has(user.role) || !!user.demo;
  const words = (n) => (n.t === 'T' ? 1 : (n.c || []).reduce((k, c) => k + words(c), 0));
  const liveWords = (n) => (n.eo ? 0 : n.t === 'T' ? 1 : (n.c || []).reduce((k, c) => k + liveWords(c), 0));
  const hasEd = (n) => !!n.ed || (n.c || []).some(hasEd);
  const hugged = new WeakSet();
  // Returns why the node goes, or false. A node that lost an admin link and is left as a bare label (a column heading, a tier
  // name) goes too. Notes: a label whose value was a note goes with it ("GLASS · To confirm"); a box left with no words goes
  // (the dashed "Confirm with chef" chip); a list that only lost a chip stays.
  const prune = (n) => {
    if (!n.c) return false;
    const before = n.c.length, framesBefore = frameKids(n);
    n.c = n.c.filter((c) => !(c.to && c.to.startsWith('/admin') && !canOpen(user, c.to)));
    let lost = n.c.length < before, noteText = false, noteKid = false;
    // An Edit Mode field whose text is a note (a demo manager's "Bar lead to add" pour price) stays, blank, for Edit Mode
    // only (eo), so the field is still there to fill in (Nov 11 release: both demos get the same Edit Mode fields).
    if (staff) n.c = n.c.filter((c) => { if (c.t !== 'T') return true; const s = withoutNotes(c.s); if (s === null) return true; if (s) { setText(c, s); return true; } noteText = true; if (c.ed) { c.s = ''; delete c.segs; c.eo = 1; return true; } return false; });
    n.c = n.c.filter((c) => { const why = prune(c); if (why === 'admin') lost = true; if (why === 'note') noteKid = true; return !why; });
    // A fixed-height card that lost a whole part (Spirits: "Our bottles", whose Add bottle chips only managers get) hugs
    // what's left instead of keeping the empty space, and a wrapping grid of them makes each row one height.
    // Nov 11, Tommy: "fix this" (the Spirits cards were twice as tall as their words).
    if (n.wrap && n.lm === 'H' && n.c.some((c) => hugged.has(c))) n.ca = 'S';
    if (n.lm === 'V' && n.sv === 'F' && frameKids(n) < framesBefore) { n.sv = 'H'; hugged.add(n); }
    if (n === page.main) return false;
    if (lost && words(n) <= 1) return 'admin';
    if (noteText && liveWords(n) <= 1) { if (hasEd(n)) { n.eo = 1; return false; } return 'note'; }
    if (noteKid && words(n) === 0) return 'note';
    return false;
  };
  prune(page.main);
  // A story band left with only its headings (its words were a note to the bar lead) goes.
  if (staff) for (const st of findAll(page.main, byName('The story'))) {
    const copy = find(st, byName('Copy'));
    if (copy && !find(st, (x) => x.vid) && texts(copy).length <= 2) { const p = parentOf(page.main, st); if (p) p.c = p.c.filter((x) => x !== st); }
  }
  return page;
}

/** Dish names written into the design before the Food Book (Oct 28) renamed them. */
const OLD_DISH = { 'Short Rib': 'Braised Short Rib', Cauliflower: 'Roasted Cauliflower', Agnolotti: 'Squash Agnolotti', 'Beet Confit': 'Beet Salad', 'Scallop Rockefeller': 'Scallops Rockefeller', 'Mike’s Vegas Pie': 'Mike’s Vegas Winner', "Mike's Vegas Pie": 'Mike’s Vegas Winner' };
/** "Pairs with" cards on wine, beer and spirit pages: each dish opens its own page, under its menu name.
 *  A dish that's no longer on the menu (archived) leaves the card; an empty card goes. */
function linkDishPairs(page, recipes, demo = false) {
  const byName = new Map(recipes.map((e) => [squash(e.data.name), e]));
  const menu = recipes.map((e) => e.data.name);
  for (const card of findAll(page.main, (n) => n.n === 'Pairs with' && (n.c || []).some(startsWith('Pair · ')))) {
    card.c = card.c.filter((c) => {
      if (!startsWith('Pair · ')(c)) return true;
      const old = c.n.slice(7);
      // A demo copy (Nov 15, audit 23): The Baldwin's dish becomes the demo menu's closest one, or goes.
      const e = byName.get(squash(OLD_DISH[old] || old)) || (demo ? byName.get(squash(demoDish(OLD_DISH[old] || old, menu))) : null);
      if (!e) return false;
      c.to = '/' + e.slug; c.n = 'Pair · ' + e.data.name;
      const t = texts(c)[0]; if (t && t.s === old) setText(t, e.data.name);
      return true;
    });
    if (!card.c.some(startsWith('Pair · '))) { const p = parentOf(page.main, card); if (p) p.c = p.c.filter((x) => x !== card); }
  }
}

/** "Classic cocktails" lists on spirit pages: each drink is a row with its photo and an arrow, and opens its page. */
let arrowSvg;
function linkClassicLists(page, classics) {
  arrowSvg ??= (() => { const f = baseIndex().find((x) => x.slug === 'spirit/liqueurs')?.file; const row = f && find(basePage(f).main, startsWith('Sub · ')); return row ? find(row, (n) => n.t === 'S')?.svg : null; })();
  const bySq = new Map(classics.map((e) => [squash(e.data.name), e]));
  for (const card of findAll(page.main, (n) => n.n === 'Classic cocktails' && (n.c || []).some(startsWith('Classic · ')))) {
    card.c = card.c.map((c) => {
      if (!startsWith('Classic · ')(c)) return c;
      const e = bySq.get(squash(c.n.slice(10)));
      if (!e) return c;
      const [name, desc] = texts(c);
      const thumb = { t: 'R', n: 'IMG/' + e.data.name, w: 48, h: 48, sh: 'F', sv: 'F', r: 10, f: e.data.photo ? [{ img: e.data.photo, m: 'FILL' }] : [{ c: '#E7DECF' }] };
      const copy = { t: 'F', n: 'Copy', w: c.w - 90, h: c.h, sh: 'L', sv: 'H', lm: 'V', gap: 3, c: [name, desc].filter(Boolean).map((t) => ({ ...t, sh: 'L', ar: 'H' })) };
      const arrow = arrowSvg ? [{ t: 'S', n: 'icon', w: 18, h: 18, sh: 'F', sv: 'F', svg: arrowSvg }] : [];
      return { ...c, to: '/' + e.slug, lm: 'H', gap: 14, ca: 'C', c: [thumb, copy, ...arrow] };
    });
  }
}

/** Food Book pairings name a wine ("Thomas Schmitt Riesling") or a cocktail ("Side Car"); find its page in the book. */
const squash = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^the\s+/, '').replace(/[^a-z0-9]/g, '');
/** The drawn bowl from the Food Matrix design (no photo yet). */
const bowlSvg = () => find(basePage('13-2')?.main || {}, byName('Shape · Bowl'))?.svg || null;
function pairingLinks(db) {
  const wines = ordered(db, 'wine').map((w) => {
    const name = w.data.name || '';
    const nick = (name.match(/['‘’]([^'‘’]+)['‘’]/) || [])[1];
    return { slug: w.slug, photo: w.data.bottle_img, keys: [squash(name.replace(/['‘’][^'‘’]*['‘’]/g, '')), squash(name.replace(/['‘’][^'‘’]*['‘’]/g, '').replace(/^(ch[aâ]teau|domaine)\s+/i, '')), nick && squash(nick)].filter((k) => k && k.length >= 4) };
  });
  const drinks = [...ordered(db, 'classic'), ...ordered(db, 'house')].map((c) => ({ slug: c.slug, photo: c.data.photo, key: squash(c.data.name) }));
  return {
    bowl: bowlSvg(),
    wine: (nm) => { const q = squash(nm); return wines.find((w) => w.keys.some((k) => q.includes(k))) || null; },
    cocktail: (nm) => { const q = squash(nm); return drinks.find((c) => c.key === q) || drinks.find((c) => q.length >= 5 && c.key.length >= 5 && (c.key.includes(q) || q.includes(c.key))) || null; },
  };
}

/** Allergen Guide grid: one row per dish from the Recipes collection, a mark in every column the dish is tagged with. */
const MAJOR = new Set(['Finfish', 'Shellfish', 'Tree Nut', 'Peanut']);
// Nov 15 audit (#3, #4): a column for every allergen a dish can be tagged with (Pork was missing), narrow enough that the
// dish name gets the room left over and wraps instead of being cut off. Long one-word headers may break at a soft hyphen.
const ALLERGEN_COL = 64;
const HEAD_WORD = { Nightshade: 'NIGHT\u00ADSHADE', Shellfish: 'SHELL\u00ADFISH' };
function allergenColumns(grid) {
  const head = grid.c.find((c) => c.n === 'Header');
  if (!head) return null;
  const drawn = new Map(head.c.slice(1).map((c) => [c.n, c]));
  const names = ALLERGEN_ORDER.filter((a) => ALLERGENS.includes(a)).concat(ALLERGENS.filter((a) => !ALLERGEN_ORDER.includes(a)));
  const proto = head.c[head.c.length - 1];
  head.c = [head.c[0], ...names.map((a) => {
    const cell = clone(drawn.get(a) || proto);
    cell.n = a; cell.w = ALLERGEN_COL; cell.pd = [0, 3, 0, 3]; // a little air between neighbouring headers
    const t = texts(cell)[0];
    if (t) { setText(t, HEAD_WORD[a] || a.toUpperCase()); t.ar = 'H'; t.sh = 'L'; t.ta = 'C'; }
    return cell;
  })];
  // The dish column takes what's left; its name wraps.
  const dish = head.c[0]; dish.sh = 'L';
  return names;
}
function allergenGrid(page, recipes, clear = false) {
  const grid = find(page.main, byName('Allergen grid'));
  if (!grid) return;
  const rows = grid.c.filter(startsWith('Row · '));
  const cells = rows.flatMap((r) => r.c);
  const mark = cells.find((c) => find(c, byName('Contains'))?.f?.[0]?.c === '#1E1C1A');
  const major = cells.find((c) => { const k = find(c, byName('Contains')); return k && k.f?.[0]?.c !== '#1E1C1A'; });
  const none = cells.find((c) => find(c, byName('None')));
  const names = recipes.length || clear ? allergenColumns(grid) : null;
  // The legend wraps instead of cutting a key off (a brand's wider type ran "Contains a major allergen" into the next key).
  const legend = grid.c.find((c) => c.n === 'Legend');
  if (legend) {
    legend.wrap = 1; legend.cg = 10;
    for (const k of legend.c || []) if (k.t === 'T') { k.sh = 'L'; k.ar = 'H'; } else { k.sh = 'H'; delete k.clip; }
  }
  // A store with no dishes yet: headers and legend only, none of The Baldwin's rows.
  if (!recipes.length) { if (clear) grid.c = grid.c.filter((c) => !startsWith('Row · ')(c) && !startsWith('Group · ')(c)); return; }
  const proto = rows.find((r) => !find(r, startsWith('Pill · '))) || rows[0];
  const dishProto = proto.c.find((c) => c.n === 'Dish') || proto.c[0];
  const cellProto = proto.c.find((c) => c !== dishProto) || none;
  const groupProto = grid.c.find(startsWith('Group · '));
  const head = grid.c.filter((c) => c.n === 'Header');
  const tail = grid.c.filter((c) => c.n === 'Legend' || c.n === 'Definitions');
  const cols = names || proto.c.filter((c) => c !== dishProto).map((c) => c.n);
  const out = [...head, ...courseGroups(groupProto, recipes, (e) => {
    const d = e.data;
    const r = clone(proto);
    r.n = 'Row · ' + d.name;
    r.to = '/' + e.slug;
    const tags = new Set(d.allergens || []);
    const dish = clone(dishProto);
    dish.sh = 'L';
    const t = texts(dish)[0];
    setText(t, d.name); t.ar = 'H'; t.sh = 'L';
    r.c = [dish, ...cols.map((a) => {
      const src = tags.has(a) ? (MAJOR.has(a) ? major || mark : mark) : none;
      const cell = clone(src || cellProto); cell.n = a; cell.w = ALLERGEN_COL;
      return cell;
    })];
    return r;
  })];
  grid.c = [...out, ...tail];
}

/* ---- lists on designed pages ---- */
function houseRows(page, house, { menu = false } = {}) {
  const matrix = find(page.main, byName('Cocktail matrix'));
  if (!matrix) return;
  const proto = find(matrix, startsWith('Row · Fuschia')) || matrix.c.find(startsWith('Row · '));
  const zero = matrix.c.find((n) => n.n === 'Row · Zero-proof drink');
  const made = house.map((it) => {
    const d = it.data;
    const r = clone(proto);
    r.n = 'Row · ' + d.name; r.to = '/' + it.slug;
    const im = find(r, startsWith('IMG/'));
    if (im && d.photo) im.f = img(d.photo);
    else if (im) {
      // No photo yet: a beige thumbnail with the drink's glass drawn in it.
      const g = glassShape(d.glass);
      photoToCome(im, false);
      // Nov 17: a store's own menu that doesn't print the glass draws none (no guessed coupe)
      if (g.svg && !(menu && !d.glass)) im.c = [{ t: 'S', n: 'Shape · ' + g.name, w: Math.round(im.w * 0.5), h: Math.round(im.h * 0.62), sh: 'F', sv: 'F', svg: g.svg }];
    }
    const t = texts(r);
    const build = (d.build || []).filter((b) => b && b.ingredient);
    // The base is the spirit line, never just the first line (Nov 5: "the sugar cube cannot be a base spirit").
    const base = build.find((b) => b.spirit) || (d.base ? { ingredient: d.base } : null);
    const rest = build.filter((b) => b !== base).map((b) => b.ingredient).join(', ');
    // Nov 17: a store's own menu that doesn't print the garnish shows a dash (a "to confirm" note is cut for staff, and the
    // empty cell let the next column slide over)
    [d.name, d.tableLine || rest || d.tagline || '', base ? base.ingredient : '—', d.glass || '—', d.garnish || (menu ? '—' : 'To confirm'), d.pairs || 'Ask the bar'] // no ice: Cocktail Specs (Nov 5)
      .forEach((v, i) => t[i] && setText(t[i], v));
    // The design drew garnish as a grey placeholder ("To confirm"); real garnishes read like the other columns.
    if (d.garnish && t[4] && t[3]) t[4].f = t[3].f;
    return r;
  });
  // Our own spiritless drinks replace the zero-proof placeholder row.
  const hasZero = house.some((it) => /^Spirit(less|-Free|-Less)/i.test(it.data.menuSection || '')); // + the stores' own names (Nov 17)
  const rest = matrix.c.filter((c) => !(startsWith('Row · ')(c)) || (c === zero && !hasZero));
  const at = zero && !hasZero ? rest.indexOf(zero) : rest.length - 1;
  matrix.c = [...rest.slice(0, at), ...made, ...rest.slice(at)];
}

/** A stand-in for a missing photo: the glass it's served in, drawn like the Glassware page, and "photo to come". */
let shapes;
/** The drawn glass for a glass name ("Short rocks, large ice" → the Rocks drawing), from the Glassware page. */
function glassShape(glass) {
  glassFiller({ c: [] }, glass); // loads the drawings
  const name = String(glass || '').split(/ · | or |\(|,/)[0].trim() || 'Coupe';
  const low = name.toLowerCase().replace(/ and /g, ' & ').replace(/mule mug/, 'copper mug');
  return { name, svg: shapes.get(low) || [...shapes].filter(([k]) => low.includes(k)).sort((a, b) => b[0].length - a[0].length)[0]?.[1] || null };
}
function glassFiller(proto, glass, { guess = true } = {}) {
  if (!shapes) {
    shapes = new Map();
    const gw = baseIndex().find((e) => e.slug === 'bar-basics/glassware');
    for (const g of gw ? findAll(basePage(gw.file).main, startsWith('Glass · ')) : []) {
      const sh = find(g, startsWith('Shape · '));
      if (sh) shapes.set(g.n.slice(8).toLowerCase(), sh.svg);
    }
    // Nov 12: "Wine glass" on a menu is the Glassware page's white wine glass (the same drawing the glass cards use), so a
    // spritz with no photo yet shows its glass instead of an empty panel
    if (!shapes.has('wine glass') && shapes.has('white wine')) shapes.set('wine glass', shapes.get('white wine'));
  }
  const name = String(glass || '').split(/ · | or |\(|,/)[0].trim() || 'Coupe';
  const f = clone(proto);
  const shape = find(f, startsWith('Shape · '));
  // Book wording ("Short rocks", "Small Nick and Nora", "Fancy highball") finds the longest glass name inside it.
  const low = name.toLowerCase().replace(/ and /g, ' & ').replace(/mule mug/, 'copper mug');
  const svg = shapes.get(low) || [...shapes].filter(([k]) => low.includes(k)).sort((a, b) => b[0].length - a[0].length)[0]?.[1];
  if (shape && svg) { shape.svg = svg; shape.n = 'Shape · ' + name; }
  const cap = find(f, byName('Caption'));
  // Nov 17: no glass printed on a store's own menu: no drawing, no glass name, just "photo to come"
  if (!guess && !String(glass || '').trim()) { const p = shape && parentOf(f, shape); if (p) p.c = p.c.filter((x) => x !== shape); if (cap) { setText(cap, 'PHOTO TO COME'); cap.ar = 'H'; cap.ta = 'C'; cap.w = Math.max(120, f.w - 24); } f.n = 'Glass filler · none'; return f; }
  // Two short lines, centred, never wider than the panel.
  if (cap) { setText(cap, `${name.toUpperCase()}\nPHOTO TO COME`); cap.ar = 'H'; cap.ta = 'C'; cap.w = Math.max(120, f.w - 24); cap.lh = '160%'; }
  f.n = 'Glass filler · ' + name;
  return f;
}

/** Our signatures (Cocktails page): one spec card per drink on our menu, in menu order, each linking to its page. */
const SECTION_NAME = { 'Specialty Cocktails': 'Specialty', 'BRG Staples': 'BRG staple', Martinis: 'Martini', 'Spiritless & Bubbles': 'Spiritless' };
function signatureCards(page, house, { menu = false } = {}) {
  const row = find(page.main, startsWith('Carousel · '));
  house = house.filter((e) => e.data.onMenu !== false); // off-menu drinks: in the table, not the carousel
  // Nov 17: a store's own menu: the carousel shows the drinks whose ingredients it prints (a card for "Margarita · $12"
  // alone is empty); they all stay in the table.
  if (menu && house.some((e) => (e.data.build || []).some((b) => b?.ingredient))) house = house.filter((e) => (e.data.build || []).some((b) => b?.ingredient));
  if (!row || !house.length) return;
  // Nov 5: the amounts moved to Cocktail Specs; the head links there.
  const specLink = find(page.main, byName('Link · Cocktail Specs'));
  if (specLink) specLink.to = SPECS_PATH;
  const cards = row.c.filter(startsWith('Spec · '));
  const filler = find(row, byName('Glass filler'));
  const proto = cards[0];
  // Drinks with a photo lead; the rest follow in menu order.
  const lead = [...house.filter((e) => e.data.photo), ...house.filter((e) => !e.data.photo)];
  row.c = lead.map((e) => {
    const d = e.data;
    const card = clone(proto);
    card.n = 'Spec · ' + d.name; card.to = '/' + e.slug;
    const im = find(card, startsWith('IMG/'));
    if (im && d.photo) { im.f = img(d.photo); im.n = 'IMG/' + d.name; }
    else if (im && filler) Object.assign(im, glassFiller(filler, d.glass, { guess: !menu }), { sh: im.sh, sv: im.sv });
    const pill = find(card, startsWith('Pill · '));
    // Nov 17: a store's own menu names its own section ("Tequila Cocktails · $15")
    const pillText = [(menu && d.menuSection) || SECTION_NAME[d.menuSection] || 'On the menu', d.price && '$' + d.price].filter(Boolean).join(' · ');
    if (pill) { pill.n = 'Pill · ' + pillText; setText(texts(pill)[0], pillText); }
    const name = find(card, byName('Name'));
    const nt = texts(name);
    setText(nt[0], d.tagline || (menu ? 'On our menu' : null) || (SECTION_NAME[d.menuSection] ? SECTION_NAME[d.menuSection] + (d.menuSection === 'Martinis' ? '' : ' cocktail') : 'Our signature'));
    setText(nt[1], (d.name || '').toUpperCase());
    // Long names and ingredients wrap inside the card instead of being cut off.
    const spec = find(card, byName('Spec'));
    const col = spec ? spec.w - (spec.pd ? spec.pd[1] + spec.pd[3] : 0) : name.w;
    name.w = col; name.sh = 'F';
    for (const t of nt) { t.ar = 'H'; t.w = col; t.sh = 'F'; }
    if ((d.name || '').length > 13) nt[1].z = Math.round((nt[1].z || 28) * 0.86); // long names stay on one line
    // Cards stay one size: up to 4 ingredients, then "+ N more" (the card opens the drink). No amounts (Nov 5): those are
    // on Cocktail Specs, for the bartenders.
    const all = (d.build || []).filter((b) => b && b.ingredient);
    const build = all.length > 4 ? [...all.slice(0, 3), { ingredient: `+ ${all.length - 3} more`, more: true }] : all;
    repeat(find(card, byName('Build')), startsWith('Line · '), build, (l, b) => {
      l.n = b.more ? 'Line · More' : 'Line · ' + b.ingredient;
      const t = texts(l); setText(t[0], b.ingredient); t[0].ar = 'H'; t[0].sh = 'L';
      if (b.more) { t[0].f = [{ c: '#C49A6C' }]; t[0].fs = 'SemiBold'; t[0].z = Math.min(t[0].z || 15, 14); }
    });
    const det = find(card, byName('Details'));
    for (const [label, v] of [['Glass', d.glass], ['Garnish', d.garnish], ['Pairs with', d.pairs]]) {
      const r = find(det, byName(label)); if (r) { const t = texts(r)[1]; setText(t, v || (label === 'Pairs with' ? 'Ask the bar' : 'To confirm')); t.ar = 'H'; t.sh = 'L'; r.sh = 'L'; }
    }
    return card;
  });
  const count = find(page.main, byName('Carousel count'));
  if (count) setText(count, `1–2 of ${house.length}`);
}

const parentOf = (root, node) => (root.c || []).includes(node) ? root : (root.c || []).reduce((hit, c) => hit || parentOf(c, node), null);
/** Group headers for the courses with dishes, cloned from the drawn one ("SNACKS & SMALL PLATES  12"). */
function courseGroups(proto, dishes, fill) {
  const out = [];
  // The courses in the order the dishes come (ordered() puts The Baldwin's in COURSES order, a store's own in its menu's)
  for (const course of [...new Set(dishes.map((e) => e.data.course))].filter((c) => COURSES.includes(c))) {
    const list = dishes.filter((e) => e.data.course === course);
    if (!list.length) continue;
    const g = clone(proto);
    g.n = 'Group · ' + course.toUpperCase();
    const t = texts(g);
    setText(t[0], course.toUpperCase());
    if (t[1]) setText(t[1], list.length);
    out.push(g, ...list.map(fill));
  }
  return out;
}
const FOOD_GROUPS = new Set(['Group · PASSED BITES', 'Group · PLATES', 'Group · DESSERT']);
function foodMatrix(page, dishes) {
  const table = find(page.main, byName('Matrix table'));
  if (!table) return;
  const rows = table.c.filter(startsWith('Row · '));
  const normal = rows.find((r) => r.n === 'Row · Short Rib') || rows[0];
  const proto = table.c.find(startsWith('Group · '));
  const noPhoto = find(table, byName('Thumb · Photo to come')); // the drawn bowl, for dishes without a photo
  const fill = (e) => {
    const d = e.data;
    const r = clone(normal);
    r.n = 'Row · ' + d.name;
    r.to = '/' + e.slug; // every dish opens its full page
    const im = find(r, startsWith('IMG/'));
    if (im && d.photo) im.f = img(d.photo);
    else if (im && noPhoto) { const p = parentOf(r, im); p.c = p.c.map((c) => (c === im ? clone(noPhoto) : c)); }
    const dish = find(r, byName('Dish'));
    const dt = texts(dish);
    setText(dt[0], d.name); if (dt[1]) setText(dt[1], d.description || 'Chef to add description');
    // Long names wrap instead of being cut off.
    const tr = find(dish, byName('Title row'));
    if (tr) tr.sh = 'L';
    dt[0].sh = 'L'; dt[0].ar = 'H';
    const st = find(r, byName('Station')); if (st) { setText(texts(st)[0], d.station || '—'); if (!d.station) st.n = 'Station · none'; }
    repeat(find(r, byName('Allergens')), startsWith('Pill · '), d.allergens?.length ? d.allergens : ['None listed'], (p, a) => { p.n = 'Pill · ' + a; setText(texts(p)[0], a.toUpperCase()); });
    const pr = find(r, byName('Pairing')); if (pr) { setText(texts(pr)[0], d.pairing || '—'); if (!d.pairing) pr.n = 'Pairing · none'; }
    return r;
  };
  // The drawn course groups (and their rows) give way to the menu's courses; the Bar group stays as drawn.
  const out = [];
  let skip = false, placed = false;
  for (const c of table.c) {
    if (startsWith('Group · ')(c)) {
      skip = FOOD_GROUPS.has(c.n);
      if (skip && !placed) { out.push(...courseGroups(proto, dishes, fill)); placed = true; }
      if (skip) continue;
    } else if (skip && startsWith('Row · ')(c)) continue;
    else if (!startsWith('Row · ')(c)) skip = false;
    out.push(c);
  }
  table.c = out;
}

/** Two-column bodies even out their columns in the browser (see Balanced in FigmaNode). */
function balance(page) {
  if (!page) return page;
  for (const b of findAll(page.main, (n) => n.n === 'Body' && n.lm === 'H' && (n.c || []).length === 2 && n.c.every((c) => c.lm === 'V'))) b.bal = 1;
  return page;
}

/** The tick drawn in Figma (Food Matrix filters), reused by every checkbox. */
let tick;
const tickIcon = () => (tick ??= find(find(basePage('13-2')?.main || {}, (n) => n.n === 'Checkbox' && (n.c || []).length) || {}, (n) => n.t === 'S') || null);

export function assemble(db, file) {
  const entry = /^e\d+$/.test(file) ? getEntry(db, Number(file.slice(1))) : null;
  // A page from another store's entries doesn't exist here (shared collections are everyone's).
  if (entry && !SHARED.has(entry.collection) && entry.storeId !== SCOPE.store) return null;
  if (entry?.archivedAt) return null; // archived: out of the book until restored
  const page = assembleRaw(db, file);
  if (page?.empty || page?.story || page?.floor) return page;
  if (page) wire(page, { entry, file, slug: baseIndex().find((x) => x.file === file)?.slug, icon: tickIcon(), recipes: ordered(db, 'recipe'), house: ordered(db, 'house'), wines: ordered(db, 'wine'),
    videos: () => libraryVideos({ recipes: ordered(db, 'recipe'), house: ordered(db, 'house'), classics: ordered(db, 'classic'), db }) });
  if (page?.sampleOf) {
    const { slug, statics, menu } = page.sampleOf; delete page.sampleOf;
    const recipes = ordered(db, 'recipe'), house = ordered(db, 'house');
    genericize(page, slug, { topBar: menu ? 'quiz' : true, store: SCOPE.row, statics, terms: baldwinNames(db, [...recipes, ...house].map((e) => e.data.name)), ours: menu ? ownWords(db) : null, has: { house: house.length, wine: ordered(db, 'wine').length, beer: ordered(db, 'beer').length } });
  }
  // Nov 17: a real store that isn't The Baldwin's book never shows The Baldwin's menu name ("Opening Menu · Fall 2026") in
  // the top bar, on any page (the Sommelier hub and levels are drawn from the account's pages without the scrub).
  if (page?.main && isGeneric() && !isSample(db)) for (const n of findAll(page.main, (x) => x.n === 'Menu chip')) { const p = parentOf(page.main, n); if (p) p.c = p.c.filter((x) => x !== n); }
  // Managers get an Add row after every list of dishes, cocktails, wines and bottles (staff never see them).
  if (page && !entry && canOpen(SCOPE.user, '/admin/pages/recipe/new')) { addRows(page, baseIndex().find((x) => x.file === file)?.slug, db, SCOPE.store); tableRoles(page); } // (the "+ Add" rows join their table)
  // Edit Mode (Nov 11): what this person can change in place on the page (nothing, for staff).
  if (page && canOpen(SCOPE.user, '/admin')) bindEdits(db, page, { entry, slug: baseIndex().find((x) => x.file === file)?.slug, title: baseIndex().find((x) => x.file === file)?.title,
    tpl: entry && COLLECTIONS[entry.collection]?.template ? basePage(COLLECTIONS[entry.collection].template) : null,
    can: (col, id) => canOpen(SCOPE.user, `/admin/pages/${col}/${id || 'new'}`), lists: { beer: () => ordered(db, 'beer') } });
  // Archive where items live (Nov 12): rows and cards a manager can archive carry a small Archive button (staff: nothing).
  if (page && canOpen(SCOPE.user, '/admin')) markArchive(db, page, { entry, can: (col) => canOpen(SCOPE.user, `/admin/pages/${col}/new`), list: (col) => ordered(db, col) });
  // Nov 17: a store's own pages are drawn from The Baldwin's templates (the Fuschia Satin, Short Rib, Caymus and Willett
  // pages), whose text layers keep The Baldwin's names as their names. A text layer named for one of The Baldwin's dishes,
  // drinks, wines or bottles takes its own words as its name (the Fig & Fire demo's sampleScrub does the same).
  if (page?.main && isGeneric() && !isSample(db) && menuBook(db)) {
    const theirs = baldwinLayers(db), ours = ownWords(db);
    const hit = (v) => theirs.test(ours ? String(v).replace(ours, ' ') : String(v));
    for (const t of findAll(page.main, (x) => x.t === 'T' && x.n && x.n !== x.s)) if (hit(t.n)) t.n = String(t.s || '').slice(0, 60) || 'Text';
    // A hidden previous / next button (the first or last on a list) keeps the template's words: they go too.
    for (const b of findAll(page.main, (x) => x.op === 0)) for (const t of texts(b)) if (t.s && hit(t.s)) { setText(t, ''); t.n = 'Text'; }
  }
  if (page?.main && isSample(db)) sampleScrub(db, page);
  return balance(forViewer(page, SCOPE.user));
}

/** Where the signed-in person stands on a level's final and practical (Nov 8). */
function levelStatus(db, file) {
  const L = LEVELS.find((x) => x.file === file); const uid = SCOPE.user?.id;
  if (!L || !uid) return { passedAt: null, practical: null };
  const passed = db.prepare('SELECT score, total, at FROM quiz_attempts WHERE user_id = ? AND quiz = ? ORDER BY at').all(uid, 't:' + L.final).find((r) => r.score >= passFor(r.total));
  const pr = L.practical ? db.prepare('SELECT s.at, u.name by_name FROM signoffs s LEFT JOIN users u ON u.id = s.by_user WHERE s.device = ? AND s.quiz = ? AND s.store_id = ?').get('u' + uid, L.practical, SCOPE.store) : null;
  return { passedAt: passed?.at || null, practical: pr ? { at: pr.at, by: pr.by_name } : null };
}
function assembleRaw(db, file) {
  // Study Guide chapters: drawn from the France chapter's design (Figma 362:2), one per content/manual/<slug>.json
  if (/^m-/.test(file)) {
    const ch = chapterBySlug(file.slice(2)); const tpl = basePage('362-2');
    if (!ch || !tpl) return null;
    if (SCOPE.user) markRead(db, SCOPE.user.id, ch.slug);
    return chapterPage(tpl, ch, { all: levelChapters(ch), prog: progress(db, SCOPE.user?.id, SCOPE.store), slugs: new Set(baseIndex().map((x) => x.slug)) });
  }
  // The Cocktail Program (Nov 8): a course page per level, drawn from the Sommelier Level 1 page (Figma 392:31)
  // Program hubs (Nov 8): drawn from the Sommelier Program hub (Figma 391:32)
  const hubOf = PROGRAMS.find((p) => !p.external && file === p.key + '-hub' && chaptersOf(p.key).length); // the Sommelier's hub is its own page
  if (hubOf) {
    const tpl = basePage('391-32'); if (!tpl) return null;
    const certified = new Set(SCOPE.user ? certificatesFor(db, SCOPE.user, SCOPE.store, null).map((c) => c.key) : []);
    // Nov 12: a level by invitation (Master of the Bar) this person can't open yet
    const locked = new Set(LEVELS.filter((L) => L.program === hubOf.key && !canTake(db, SCOPE.user, SCOPE.store, L)).map((L) => L.file));
    return programHub({ ...tpl, name: hubOf.name }, { program: hubOf.key, done: sectionsDone(db, SCOPE.user?.id), certified, locked });
  }
  const bl = LEVELS.find((x) => x.file === file && chaptersOf(x.program, x.level).length);
  if (bl) {
    const tpl = basePage('392-31'); if (!tpl) return null;
    const uid = SCOPE.user?.id;
    const passed = uid && db.prepare('SELECT score, total, at FROM quiz_attempts WHERE user_id = ? AND quiz = ? ORDER BY at').all(uid, 't:' + bl.final).find((r) => r.score >= passFor(r.total));
    const practical = uid && bl.practical ? db.prepare('SELECT s.at, u.name by_name FROM signoffs s LEFT JOIN users u ON u.id = s.by_user WHERE s.device = ? AND s.quiz = ? AND s.store_id = ?').get('u' + uid, bl.practical, SCOPE.store) : null;
    // Nov 12: Master of the Bar is by invitation (server/invite.mjs)
    const invite = bl.invite ? { open: canTake(db, SCOPE.user, SCOPE.store, bl), staff: SCOPE.user?.role === 'staff', invited: invitationOf(db, SCOPE.user, SCOPE.store, bl) } : null;
    return barPage({ ...tpl, name: `${programDef(bl.program).name} · Level ${bl.level}` }, { L: bl, level: bl.level, done: sectionsDone(db, uid), passedAt: passed?.at || null, practical: practical ? { at: practical.at, by: practical.by_name } : null, invite });
  }
  // v3 lessons (Nov 1): one per chapter section, drawn from Figma 403:45
  const lm = /^l-(.+)~(\d+)$/.exec(file);
  if (lm) {
    const ch = chapterBySlug(lm[1]); const i = Number(lm[2]); const tpl = basePage('403-45'); const chTpl = basePage('362-2');
    if (!ch || !tpl || !chTpl || !ch.sections[i]) return null;
    // Nov 12: a lesson in a level by invitation opens its level page (with "By invitation · ask your manager") until invited
    const lockedL = lockedLevelOf(db, SCOPE.user, SCOPE.store, ch);
    if (lockedL) return assembleRaw(db, lockedL.file);
    if (SCOPE.user) markRead(db, SCOPE.user.id, ch.slug);
    // Nov 12: Level 1's spirit lessons list this store's own house cocktails and bottles (study.mjs, withOurs)
    return lessonPage(tpl, chTpl, ch, i, { done: sectionsDone(db, SCOPE.user?.id), ours: () => ({ house: ordered(db, 'house'), shelf: ordered(db, 'shelf') }) });
  }
  if (/^e\d+$/.test(file)) {
    const e = getEntry(db, Number(file.slice(1)));
    return e ? entryPage(db, e) : null;
  }
  let page = basePage(file);
  if (!page) return null;
  const slug = baseIndex().find((x) => x.file === file)?.slug ?? '';
  // Nov 20: the foundation book is drawn with Fig & Fire as its restaurant. A store reading it without the scrub (a designed
  // book with no account version of the page: a fresh install, the tests) gets its own name in the scripts.
  if (!isGeneric() && !accountPageFor(file)) storeLines(page, SCOPE.row);
  // wine regions and countries in the approved layout (Nov 1, Figma 377:2): photo, what they make, style dots, profile
  // (Dec 1: the REGION_V2=0 switch back to the Nov 1 design export is gone; nobody used it.)
  if (regionData(slug) && wineKind(slug)) { const v2 = regionPage(basePage(regionData(slug).isGrape ? '111-4' : '377-2'), page, slug, { video: wineVideos(db).get(slug) }); if (v2) page = v2; }
  // the Sommelier Program, video first (Nov 1): the Study Guide index is now the Level 1 course
  if (slug === HUB) {
    // Nov 19: the hub's finals band shows each level's certificate, and Level 4 (by invitation) stays locked until invited
    const certified = new Set(SCOPE.user ? certificatesFor(db, SCOPE.user, SCOPE.store, null).map((c) => c.key) : []);
    const locked = new Set(LEVELS.filter((L) => L.program === 'somm' && !canTake(db, SCOPE.user, SCOPE.store, L)).map((L) => L.file));
    return hubPage(page, { done: sectionsDone(db, SCOPE.user?.id), demo: !!SCOPE.user?.demo, certified, locked });
  }
  if (slug === L1) return level1Page(page, { done: sectionsDone(db, SCOPE.user?.id), ...levelStatus(db, 'somm-1') });
  if (slug === GUIDE) { const l1 = baseIndex().find((x) => x.slug === L1); const p1 = l1 && basePage(l1.file); if (p1) return level1Page(p1, { done: sectionsDone(db, SCOPE.user?.id), ...levelStatus(db, 'somm-1') }); return guideIndex(page, { prog: progress(db, SCOPE.user?.id, SCOPE.store) }); }
  if (slug === L2) {
    const l1 = baseIndex().find((x) => x.slug === L1); const p1 = l1 && basePage(l1.file); const done = sectionsDone(db, SCOPE.user?.id);
    const old = level2Page(page, { done, course: p1 && find(p1.main, byName('The course')) });
    // Nov 8: Level 2 on the Level 1 layout, like the Cocktail and Beer levels (Tommy: "Yes")
    const p2 = l1 && basePage(l1.file);
    return p2 ? { ...level2OnLevel1(p2, old, { done, ...levelStatus(db, 'somm-2') }), name: page.name } : old;
  }
  if (isGeneric()) {
    // Dec 17 (Idea Board 57): a store's own Our Story, written by its managers on the page, wins over the starter page
    // and over Fig & Fire's sample words. The page is drawn by the app (src/components/OwnStory.tsx), not a template.
    if (slug === 'our-story') { const s = ownPage(db, SCOPE.store, slug); if (hasStory(s)) return { id: file, name: 'Our Story', story: s }; }
    // Dec 18 (Idea Board 57 B): its own Floor Plan, built on the page (src/components/OwnFloor.tsx)
    if (slug === 'floor-plan') { const f = ownPage(db, SCOPE.store, slug); if (hasFloor(f)) return { id: file, name: 'Floor Plan', floor: f }; }
    // Nov 17: a store with its own menu loaded gets Home, Quizzes and the Video Library from it (MENU_PAGES)
    if (classify(slug) === 'own' && MENU_PAGES.has(slug) && menuBook(db)) {
      const statics = snapshotShelves(page);
      return Object.assign(menuHome(db, linkPairings(db, fullBook(db, file, page)), slug), { sampleOf: { slug, statics, menu: true } });
    }
    if (!isSample(db) || classify(slug) !== 'own') return linkPairings(db, genericPage(db, file, slug, page));
    // Filled like The Baldwin's page; assemble() writes The Baldwin's names out after the videos and photos are in.
    const statics = snapshotShelves(page);
    const filled = fillSample(linkPairings(db, fullBook(db, file, page)), slug, { recipes: ordered(db, 'recipe'), house: ordered(db, 'house'), wines: ordered(db, 'wine') });
    return Object.assign(filled, { sampleOf: { slug, statics } });
  }
  return linkPairings(db, fullBook(db, file, page));
}

/** Dec 17 (Idea Board 57, Tommy approved): pages that are empty for this store, so a path step that points at one stays
 *  hidden from staff until a manager fills it in. Mirrors what assembleRaw/genericPage draw: a self-signed-up store's own
 *  pages (Our Story, Floor Plan, the libraries…) until it has its own, the Food Matrix with no dishes, the Back Bar with no
 *  bottles. The Baldwin's designed book and the Fig & Fire sample have none. Call inside withStore. */
export function hiddenSlugs(db) {
  const out = new Set();
  if (!isGeneric() || isSample(db)) return out;
  for (const e of baseIndex()) {
    const s = e.slug;
    if (!s || classify(s) !== 'own') continue;
    if (MENU_PAGES.has(s) && menuBook(db)) continue;
    if (s === 'our-story' && hasStory(ownPage(db, SCOPE.store, s))) continue;
    if (s === 'floor-plan' && hasFloor(ownPage(db, SCOPE.store, s))) continue;
    out.add(s);
  }
  if (!ordered(db, 'recipe').length) out.add('food-matrix');
  if (!ordered(db, 'shelf').length) out.add('the-bar/back-bar');
  return out;
}

/** Nov 16, Tommy: "any time you have a pair or suggestion to something else on the app make sure you make it a hyperlink."
 *  Every pairing printed as words (Home's focus dish, the Food Matrix, the cocktail cards and table) links each name it
 *  finds in the book to that page. `pl` holds [name, path] pairs; FigmaNode links the name wherever it sits in the text,
 *  so a later rename of the words (the sample book, a generic store) just leaves it unlinked. Dish pages, wine pages and
 *  spirit pages already link theirs (the Pairings band, linkDishPairs). */
function linkPairings(db, page) {
  if (!page?.main) return page;
  const drinks = pairingLinks(db);
  const recipes = ordered(db, 'recipe');
  const dishes = new Map(recipes.map((e) => [squash(e.data.name), e]));
  const dish = (nm) => dishes.get(squash(OLD_DISH[nm] || nm)) || null;
  const drink = (nm) => drinks.wine(nm) || drinks.cocktail(nm);
  const mark = (t, find1, many = false) => {
    if (!t?.s || t.pl) return;
    const names = many ? t.s.split(/,| · /).map((x) => x.trim()).filter(Boolean) : [t.s.trim()];
    const pl = names.map((nm) => { const hit = find1(nm); return hit ? [nm, '/' + hit.slug] : null; }).filter(Boolean);
    if (pl.length) t.pl = pl;
  };
  // Home: tonight's pre-shift focus ("Micheletti Bolgheri · the pairing to suggest")
  const hero = find(page.main, (n) => (n.n || '').startsWith('Hero · '));
  const stat = hero && find(hero, byName('Stat'));
  if (stat) mark(texts(stat)[0], drink);
  // Food Matrix cells and Home's Food Matrix preview: a cell holding just the wine
  // (the Bar group's rows pair a drink with a dish, so a cell can name either)
  for (const cell of findAll(page.main, (n) => n.n === 'Pairing' && !n.to && texts(n).length === 1)) mark(texts(cell)[0], (nm) => drink(nm) || dish(nm));
  // Cocktail cards: Details › Pairs with (dishes, comma-separated)
  for (const det of findAll(page.main, byName('Details'))) { const r = find(det, byName('Pairs with')); if (r) mark(texts(r)[1], dish, true); }
  // The cocktail table: the last column is Pairs with
  const matrix = find(page.main, byName('Cocktail matrix'));
  for (const r of (matrix?.c || []).filter(startsWith('Row · '))) { const t = texts(r); if (t.length >= 6) mark(t[5], dish, true); }
  return page;
}

/** A designed page filled from this store's own lists (The Baldwin's book, and the Mise demo's own pages). */
function fullBook(db, file, page) {
  if (file === '23-2') {
    const SITES = { 'Restaurant · J.Baldwin’s': 'https://www.jbaldwins.com', 'Restaurant · Testa Barra': 'https://www.testabarra.com', 'Restaurant · The Baldwin': 'https://thebaldwinshelby.com' };
    for (const [n, url] of Object.entries(SITES)) { const card = find(page.main, byName(n)); if (card) card.to = url; }
  }
  linkDishPairs(page, ordered(db, 'recipe'), isDemoStore(db));
  linkClassicLists(page, ordered(db, 'classic'));
  if (file === '4-2') fillHome(db, page, { store: SCOPE.row, user: SCOPE.user, recipes: ordered(db, 'recipe'), house: ordered(db, 'house'), wines: ordered(db, 'wine'), bowl: bowlSvg() });
  if (file === '14-2') { classicTable(page, ordered(db, 'classic')); houseRows(page, ordered(db, 'house')); signatureCards(page, ordered(db, 'house')); }
  if (file === '13-2') foodMatrix(page, ordered(db, 'recipe'));
  if (file === '17-2') allergenGrid(page, ordered(db, 'recipe'));
  const entry = baseIndex().find((x) => x.file === file);
  if (entry && wineKind(entry.slug)) { if (!page.v2) learnMore(page, entry, wineVideos(db).get(entry.slug), basePage); wineFollyLink(page, entry.slug, basePage); }
  if (file === '25-2') wineCards(page, wineVideos(db));
  if (entry && entry.slug.startsWith('spirit/')) fillShelf(page, entry.slug, baseIndex(), ordered(db, 'shelf'), basePage);
  if (file === '25-2') fillWinePage(page, ordered(db, 'wine'), basePage);
  if (file === '25-2') wineProgram(page, ordered(db, 'recipe'), isDemoStore(db));
  if (entry && wineKind(entry.slug)) fillWineShelf(page, entry.slug, entry.title, ordered(db, 'wine'), basePage);
  if (file === '26-2') fillBeerPage(page, baseIndex(), ordered(db, 'beer'), basePage);
  if (entry && entry.slug.startsWith('beer/')) fillBeerStyle(page, entry.slug, baseIndex(), ordered(db, 'beer'), basePage);
  if (file === '294-2') fillBackBar(page, ordered(db, 'shelf'), ordered(db, 'house'));
  if (file === '430-17') fillSpecs(page, ordered(db, 'house'), ordered(db, 'classic'));
  return page;
}

/** A store's own Home, Quizzes and Video Library (Nov 17), after they're filled from its own menu like The Baldwin's. */
function menuHome(db, page, slug) {
  const m = page?.main;
  if (slug !== '' || !m) return page;
  const recipes = ordered(db, 'recipe');
  const drop = (n) => { const p = n && parentOf(m, n); if (p) p.c = p.c.filter((x) => x !== n); };
  // Browse the Book: the design's three food tiles, counted from this menu's own courses (Small Plates · Mains · Pizza &
  // Pasta). A tile takes the course's own name when one course fills it; a tile no course fits goes.
  const KINDS = { 'Small Plates': /small|share|table|bites|starter|appet|craveable/i, Mains: /bone-ins|meats?\b|mains?\b|entree|fish|seafood|vibes/i, 'Pizza & Pasta': /pizza|pasta/i };
  const courses = [...new Set(recipes.map((e) => e.data.course))];
  for (const [was, re] of Object.entries(KINDS)) {
    const t = find(m, byName('Tile · ' + was));
    if (!t) continue;
    const mine = courses.filter((c) => re.test(c));
    const n = recipes.filter((e) => mine.includes(e.data.course)).length;
    if (!n) { drop(t); continue; }
    const label = mine.length === 1 ? mine[0] : was;
    t.n = 'Tile · ' + label;
    const [a, b] = texts(t);
    if (a) { setText(a, label); a.n = label; }
    if (b) setText(b, `${n} ${n === 1 ? 'item' : 'items'}`);
  }
  // Stand-in photos keep a plain layer name (the design named them for The Baldwin's dishes and drinks).
  for (const im of findAll(find(m, byName('Section · Browse')) || { c: [] }, startsWith('IMG/'))) im.n = 'IMG/Stand-in · ' + (im.n.split(' · ').slice(1).join(' · ') || 'Unsplash');
  // Tonight's focus: the design's text layers are named for The Baldwin's Short Rib; and with no photo yet, the photo box
  // takes the "photo to come" panel's colour, so on a phone (where the box keeps its height) it isn't a dark gap.
  const hero = find(m, (n) => (n.n || '').startsWith('Hero · '));
  if (hero) {
    for (const t of findAll(hero, (x) => x.t === 'T' && x.s)) t.n = String(t.s).slice(0, 60);
    const box = find(hero, byName('Photo')), im = box && find(box, startsWith('IMG/'));
    if (im && !(im.f || []).some((f) => f.img)) { box.f = clone(im.f || []); im.n = 'IMG/Photo to come'; im.sv = 'F'; }
  }
  // The photo strip is The Baldwin's plates (its Photo Library); this store's own photos aren't in yet.
  drop(find(m, byName('Section · Photo Library')));
  // The Food Matrix preview's course chips: each row's own course (the chips read it from the rows).
  const course = new Map(recipes.map((e) => ['Row · ' + e.data.name, e.data.course]));
  for (const r of findAll(find(m, byName('Section · Food Matrix')) || { c: [] }, startsWith('Row · '))) if (course.has(r.n)) r.course = course.get(r.n);
  return page;
}

/** Is this store a demo copy (either demo)? */
function isDemoStore(db) {
  if (!SCOPE.row?.company_id) return false;
  if (SCOPE.demo === undefined) SCOPE.demo = !!db.prepare('SELECT demo FROM companies WHERE id = ?').get(SCOPE.row.company_id)?.demo;
  return SCOPE.demo;
}

/** The Wine page's "Wine program" cards (drawn in Figma, Nov 15 audit 23): a price box with no price ("$—") goes. In a demo
 *  copy, the dishes they name become the demo menu's closest dish, or the line goes. */
function wineProgram(page, recipes, demo) {
  const sec = find(page.main, byName('Section · Wine program'));
  if (!sec) return;
  const menu = recipes.map((e) => e.data.name);
  const cut = (n) => { const p = parentOf(page.main, n); if (p) p.c = p.c.filter((x) => x !== n); };
  for (const card of findAll(sec, startsWith('Wine · '))) {
    for (const det of findAll(card, byName('Details'))) {
      for (const box of [...(det.c || [])]) if (texts(box).slice(1).every((t) => /^\$?\s*[—–-]?\s*$/.test(t.s || ''))) cut(box);
      if (!(det.c || []).length) cut(det);
    }
    if (!demo) continue;
    for (const pw of findAll(card, byName('Pairs with'))) {
      const t = texts(pw).find((x) => /^Pairs with /.test(x.s || ''));
      const e = t && recipes.find((r) => r.data.name === demoDish(t.s.slice(11).trim(), menu));
      if (!e) { cut(pw); continue; }
      setText(t, 'Pairs with ' + e.data.name); t.n = t.s;
      pw.to = '/' + e.slug;
      const img = find(pw, (n) => n.f?.some((f) => f.img));
      if (img && e.data.photo) { img.f = [{ img: e.data.photo, m: 'FILL' }]; img.n = 'IMG/' + e.data.name; }
    }
    for (const t of texts(card)) {
      if (/^Pairs with /.test(t.s || '')) continue;
      const v = demoMentions(t.s, menu);
      if (v === null) dropLine(card, t); else if (v !== t.s) setText(t, v);
    }
  }
}

/** A store without its own designed book: the shared library, its own lists, and empty states for its own pages. */
function genericPage(db, file, slug, page) {
  const kind = classify(slug);
  const recipes = ordered(db, 'recipe'), house = ordered(db, 'house'), wines = ordered(db, 'wine'), shelf = ordered(db, 'shelf'), beers = ordered(db, 'beer');
  if (kind === 'own' || (slug === 'food-matrix' && !recipes.length) || (slug === 'the-bar/back-bar' && !shelf.length)) return emptyPage(file, slug, SCOPE.row);
  const statics = snapshotShelves(page);
  if (file === '14-2') { classicTable(page, ordered(db, 'classic')); if (house.length) { const own = { menu: !isSample(db) }; houseRows(page, house, own); signatureCards(page, house, own); } }
  linkClassicLists(page, ordered(db, 'classic'));
  if (file === '13-2') {
    foodMatrix(page, recipes);
    // Only this store's dishes, and no group left without one.
    const table = find(page.main, byName('Matrix table')), mine = new Set(recipes.map((e) => 'Row · ' + e.data.name));
    if (table) {
      table.c = table.c.filter((c) => !startsWith('Row · ')(c) || mine.has(c.n));
      table.c = table.c.filter((c, i, a) => !startsWith('Group · ')(c) || startsWith('Row · ')(a[i + 1] || {}));
    }
  }
  if (file === '17-2') allergenGrid(page, recipes, true);
  const entry = baseIndex().find((x) => x.file === file);
  if (entry && wineKind(entry.slug)) { learnMore(page, entry, wineVideos(db).get(entry.slug), basePage); wineFollyLink(page, entry.slug, basePage); }
  if (entry && entry.slug.startsWith('spirit/') && shelf.length) fillShelf(page, entry.slug, baseIndex(), shelf, basePage);
  if (file === '25-2' && wines.length) fillWinePage(page, wines, basePage);
  if (entry && wineKind(entry.slug) && wines.length) fillWineShelf(page, entry.slug, entry.title, wines, basePage);
  if (file === '26-2' && beers.length) fillBeerPage(page, baseIndex(), beers, basePage);
  if (entry && entry.slug.startsWith('beer/') && beers.length) fillBeerStyle(page, entry.slug, baseIndex(), beers, basePage);
  if (file === '294-2' && shelf.length) fillBackBar(page, shelf, house);
  if (file === '430-17') fillSpecs(page, house, ordered(db, 'classic'));
  const menu = menuBook(db);
  return genericize(page, slug, { topBar: isSample(db) || (menu && 'quiz'), store: SCOPE.row, statics, terms: baldwinNames(db, [...recipes, ...house].map((e) => e.data.name)), ours: menu ? ownWords(db) : null, has: { house: house.length, wine: wines.length, beer: beers.length } });
}
/** Baldwin's own dish and drink names, so they're written out of the shared pages. Worked out once per menu (Nov 11: it
 *  was read again for every page in the search index, 6 s of the Mise demo's start); The Baldwin's book or the shared
 *  classics changing empties it (server/cache.mjs). */
const namesCache = storeCache();
const baldwinNames = (db, ours = []) => cached(namesCache, db, EVERY_STORE, ours.join('\u0001'), () => readBaldwinNames(db, ours));
function readBaldwinNames(db, ours) {
  // A store that names a dish or drink the same as one of Baldwin's keeps its own.
  // Nov 11: …or one inside its own name (The Baldwin's "Steak Frites" was taking out Fig & Fire's "Hanger Steak Frites").
  const mine = new Set(ours);
  const inOurs = (n) => ours.some((o) => o && o !== n && new RegExp('\\b' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(o));
  const names = ['recipe', 'house'].flatMap((col) => listEntries(db, col, 1).map((e) => e.data.name)).filter((n) => !mine.has(n) && !inOurs(n));
  return baldwinTerms(names, listEntries(db, 'classic').map((e) => e.data.name), ours);
}

/** The Baldwin's own dish, drink, wine and bottle names (and its template pages' names), for layer names (Nov 17). */
const layersCache = storeCache();
const baldwinLayers = (db) => cached(layersCache, db, EVERY_STORE, 'layers', () => {
  const names = ['recipe', 'house', 'wine', 'shelf'].flatMap((col) => listEntries(db, col, 1).map((e) => e.data.name)).filter((n) => n && n.length > 3);
  const fixed = ['The Baldwin', 'Short Rib', 'Fuschia Satin', 'Cozy Blankets', 'Caymus', 'Willett Family Estate Rye', 'Opening Menu'];
  return new RegExp([...new Set([...fixed, ...names])].sort((a, b) => b.length - a.length).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'i');
});
/** Search text for the shared library, read from the pages as other stores see them. Rebuilt when Baldwin's names change. */
/* Nov 16: read through the account's own pages when the store's account has a folder (a BRG store reads BRG's), so it's
 * kept per account. */
const libs = new Map();
function libraryEntry(db, e, terms = baldwinNames(db)) {
  if (classify(e.slug) === 'own') return indexText(e);
  const lib = libraryText(db, terms);
  return { ...e, text: lib.text.get(e.slug) || '', blurb: terms.test(e.blurb || '') ? undefined : storeText(e.blurb, SCOPE.row) };
}
function libraryText(db, terms) {
  // (a demo copy reads only its account's own pages, never shared ones, so it shares the templates' text)
  const company = SCOPE.account && !SCOPE.account.demoCopy ? SCOPE.row?.company_id : undefined;
  const k = company ? 'a' + SCOPE.account.account : '-';
  let lib = libs.get(k);
  if (!lib || lib.key !== terms.source) {
    const text = new Map();
    withStore({ id: -1, name: '', book_ready: 0, company_id: company }, () => {
      for (const x of baseIndex()) {
        if (classify(x.slug) === 'own') continue;
        const p = assemble(db, x.file);
        if (p?.main) text.set(x.slug, texts(p.main).map((t) => t.s).join(' ').replace(/\s+/g, ' ').slice(0, 1200));
      }
    });
    lib = { key: terms.source, text };
    libs.set(k, lib);
  }
  return lib;
}
/** Once at server start (Nov 11, speed): the shared library's search text (every page read as another store sees it, about
 *  a second of work) and The Baldwin's index and quiz pool, so the first sign-in or demo after a deploy doesn't wait. */
export function warmContent(db) {
  libraryText(db, baldwinNames(db));
  const row = db.prepare('SELECT * FROM stores WHERE id = 1').get();
  if (row) asVariant({ brg: isBrgCompany(db, row.company_id), restaurant: row.name, account: accountOf(row) }, () => { withStore(row, () => fullIndex(db, { text: false })); questionPool(db, row.id); });
}

/** Search text for the Mise demo's own pages, read from the pages as it sees them. */
function sampleEntry(db, e) {
  const p = assemble(db, e.file);
  return { ...e, text: p?.main ? texts(p.main).map((t) => t.s).join(' ').replace(/\s+/g, ' ').slice(0, 1200) : '', thumb: undefined, blurb: undefined };
}

/* ---- index: designed pages, minus the ones the CMS now owns, plus every CMS page ----
 * Nov 11 (speed): the index is worked out once per store (and program version) and kept until that store's book changes
 * (server/cache.mjs). The one part that depends on who's reading is the Mise demo's own pages (Home greets you by name;
 * managers see Upload Photos): their search text is read fresh, as this person sees them, on every /api/index.
 * fullIndex(db, { text: false }) skips that for callers that only need the pages' addresses and titles. */
const PREFIXES = [...Object.values(COLLECTIONS).map((c) => c.prefix), GUIDE + '/'];
const indexCache = storeCache();
/** The program version this request reads (server/variant.mjs): the Hospitality Program's lessons differ by company. */

export function fullIndex(db, { text = true } = {}) {
  const core = cached(indexCache, db, SCOPE.store, `${variantKey()}|${isGeneric() ? 1 : 0}|${isSample(db) ? 1 : 0}`, () => buildIndex(db));
  if (!text || !core.own.length) return core.list;
  const out = core.list.slice();
  for (const [i, e, extra] of core.own) out[i] = ownEntry(db, e, extra);
  return out;
}
/** Is this the cached index itself (the same list until the book changes), not one read for one person? */
const cachedLists = new WeakSet();
export const isCachedIndex = (list) => cachedLists.has(list);
/** A Mise demo page of its own, as the index shows it: read from the page as this person sees it. */
function ownEntry(db, e, extra) {
  const x = sampleEntry(db, e);
  const y = { ...x, text: (x.text || '').replace(new RegExp(THEIRS.source, 'gi'), ''), blurb: x.blurb && GROUP.test(x.blurb) ? undefined : x.blurb };
  return extra != null ? { ...y, text: (extra + ' ' + (y.text || '')).slice(0, 2400) } : y;
}
function buildIndex(db) {
  const extra = shelfSearchText(baseIndex(), ordered(db, 'shelf'), ordered(db, 'beer'));
  for (const [k, v] of wineSearchText(baseIndex(), ordered(db, 'wine'))) extra.set(k, ((extra.get(k) || '') + ' ' + v).trim());
  const sample = isSample(db);
  const terms = isGeneric() ? baldwinNames(db) : null;
  const own = []; // [position, base entry, extra search text]: the Mise demo's own pages, read per person (fullIndex)
  // The Video Library's search text is its videos (below), so it isn't read from the page.
  const later = (e) => sample && classify(e.slug) === 'own' && e.slug !== 'video-library';
  // Nov 16: the account's own pages (server/account.mjs) are searched by their own words
  const acct = SCOPE.account, acctIdx = acct ? accountIndex(acct.account) : null;
  const fromAccount = (e) => { const a = acctIdx?.get(e.file); return a && !(acct.demoCopy && !demoReads(acct.account, e.file)) ? { ...e, text: a.text, thumb: a.thumb, blurb: a.blurb } : e; };
  const base = baseIndex().filter((e) => !PREFIXES.some((p) => e.slug.startsWith(p))).map(fromAccount)
    .map((e) => (later(e) ? { ...e, text: '', thumb: undefined, blurb: undefined, later: e } : sample && classify(e.slug) === 'own' ? { ...e, text: '', thumb: undefined, blurb: undefined } : isGeneric() ? libraryEntry(db, e, terms) : e))
    .map((e) => (sample ? { ...e, text: (e.text || '').replace(new RegExp(THEIRS.source, 'gi'), ''), blurb: e.blurb && GROUP.test(e.blurb) ? undefined : e.blurb } : e))
    .map((e) => (extra.has(e.slug) ? { ...e, text: (extra.get(e.slug) + ' ' + (e.text || '')).slice(0, 2400) } : e));
  base.forEach((e, i) => { if (e.later) { own.push([i, e.later, extra.has(e.slug) ? extra.get(e.slug) : null]); delete e.later; } });
  const entries = [];
  for (const [id, c] of Object.entries(COLLECTIONS)) {
    for (const e of ordered(db, id)) {
      if (c.hasPage && !c.hasPage(e.data)) continue;
      const d = e.data;
      entries.push({
        id: 'e' + e.id, file: 'e' + e.id, slug: e.slug,
        name: `${c.section} · ${d.name}`, title: d.name, section: c.section, nav: c.nav,
        text: [d.tagline, d.description, ...(d.build || []).map((b) => b.ingredient), ...(d.flavors || []), ...(d.allergens || []), d.spiritName, d.story, d.grape, d.region, e.collection === 'wine' ? wineDescription(d) : d.notes, d.pairs].filter(Boolean).join(' ').slice(0, 1200),
        thumb: d.photo || (d.spin?.length > 1 ? d.spin[0] : '') || d.bottle_img || (e.collection === 'wine' ? WINE_FILLER : e.collection === 'shelf' ? SPIRIT_FILLER : undefined), blurb: d.description || d.tagline || (e.collection === 'wine' ? wineDescription(d) : d.notes) || undefined,
      });
    }
  }
  // Study Guide chapters (content/manual), searchable like any page
  // The Cocktail Program (Nov 8): its course page, and its lessons below
  for (const P of PROGRAMS) {
    if (P.external || !chaptersOf(P.key).length) continue; // the Sommelier hub is a designed page already in the index
    const sec = P.section || 'The Bar'; // the Hospitality Program isn't the bar's
    entries.push({ id: P.key + '-hub', file: P.key + '-hub', slug: P.slug, name: `${sec} · ${P.name}`, title: P.name, section: sec, nav: P.name,
      text: `${P.name} levels certificates ${P.ladder.join(' ')}`, blurb: `${P.name}: every level, its final and its certificate.` });
  }
  for (const L of LEVELS) {
    const P = programDef(L.program); const chs = chaptersOf(L.program, L.level); const n = chs.length;
    if (!n) continue;
    const sec = P.external ? P.name : P.section || 'The Bar'; // Nov 19: Sommelier Levels 3 and 4 sit with Levels 1 and 2
    entries.push({ id: L.file, file: L.file, slug: L.slug, name: `${P.external ? '' : sec + ' · '}${P.name} · Level ${L.level}`, title: P.external ? `Level ${L.level}` : `${P.name} · Level ${L.level}`, section: sec, nav: P.name,
      text: `${P.name} Level ${L.level} ${L.title} lessons final exam ${chs.map((c) => c.title).join(' ')}`,
      blurb: `Level ${L.level}: ${L.title}. ${n} lessons, then a ${L.len}-question final${L.practical ? ' and a practical' : ''}.` });
  }
  for (const ch of allChapters()) {
    const bar = isProgram(ch); const PN = bar && programDef(ch.program).name; const somm = bar && programDef(ch.program).external;
    if (!bar) entries.push({ id: 'm-' + ch.slug, file: 'm-' + ch.slug, slug: wholeChapterSlug(ch), name: (ch.level === 2 ? 'Level 2 · ' : 'Study Guide · ') + ch.title + ' · Whole Chapter', title: ch.title, section: ch.level === 2 ? 'Level 2' : 'Study Guide', nav: 'Sommelier Program',
      text: [ch.lead, ...ch.sections.flatMap((x) => [x.name, ...(x.know || []), ...(x.chips?.items || [])])].filter(Boolean).join(' ').slice(0, 1200), blurb: ch.lead });
    // one lesson per section (the first one is the chapter's own address)
    ch.sections.forEach((sec, i) => {
      const v = (ch.v3?.sections || []).find((x) => x.name === sec.name) || {};
      entries.push({ id: lessonFile(ch, i), file: lessonFile(ch, i), slug: lessonSlug(ch, i), name: `${somm ? `Level ${progLevel(ch)}` : bar ? `${PN} L${progLevel(ch)}` : ch.level === 2 ? 'Level 2' : 'Study Guide'} · ${ch.title} · ${sec.name}`, title: i === 0 ? ch.title : sec.name, section: somm ? `Level ${progLevel(ch)}` : bar ? PN : ch.level === 2 ? 'Level 2' : 'Study Guide', nav: bar ? PN : 'Sommelier Program',
        text: [sec.name, v.read?.bigIdea, v.read?.where, ...(v.read?.stops || []).map((x) => x.name + ' ' + x.text), ...(v.keyPoints || []).map((k) => k.big + ' ' + k.line)].filter(Boolean).join(' ').replace(/\*\*/g, '').slice(0, 1200),
        thumb: v.video?.youtubeId ? `https://i.ytimg.com/vi/${v.video.youtubeId}/mqdefault.jpg` : undefined, blurb: v.read?.bigIdea || ch.lead });
    });
  }
  // The Video Library is searched by the videos it really has (the design's sample titles were made up).
  const vids = libraryVideos({ recipes: ordered(db, 'recipe'), house: ordered(db, 'house'), classics: ordered(db, 'classic'), db });
  const lib = base.find((e) => e.slug === 'video-library');
  if (lib) lib.text = ['Video Library', ...vids.map((v) => `${v.title} ${v.by}`)].join(' ').slice(0, 2400);
  const list = [...base, ...entries];
  cachedLists.add(list);
  return { list, own };
}

/** Sidebar badges, counted from the pages themselves (Food Matrix dishes, videos, photos). */
export function sidebarCounts(db) {
  const file = (slug) => baseIndex().find((x) => x.slug === slug)?.file;
  const count = (slug, pred) => { const f = file(slug); const p = f && assemble(db, f); return p?.main ? findAll(p.main, pred).length : 0; };
  return {
    'Food Matrix': count('food-matrix', (n) => n.meta?.inGroup && n.meta.inGroup !== 'Bar'),
    'Video Library': count('video-library', (n) => (n.n || '').startsWith('Video · ')),
    'Photo Library': count('photo-library', (n) => (n.n || '').startsWith('Photo · ')),
  };
}
