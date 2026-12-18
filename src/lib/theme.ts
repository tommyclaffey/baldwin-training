// The theme layer (Nov 12, Tommy: "it is the same app so it should feel the same"). Every brand uses the same layouts and
// the same components; a brand only changes the paint: colours, the type face for each role, the logo, the photos and its
// accent (The Baldwin's script line, Mise's one piece of painter's tape). Replaces the Nov 10 "Mise skin", which re-coloured
// The Baldwin's pages for Mise one page type at a time.
//
// How it fits together:
//   1. ROLES: colour roles (page, card, ink, inverse panel, accent…) and type roles (page title, section heading, label…).
//   2. THEMES: one object per brand that fills every role. The Baldwin's values are its own palette (src/styles.css, the
//      Figma file), Mise's come from the Mise brand guide (Figma 01 · Brand guide, 518:74; section 25 on 09 · Proposals).
//   3. DRAWN: the pages are exported from Figma, where they were drawn in The Baldwin's paint. DRAWN says which role each
//      drawn colour plays (one table, the same for every brand), so `themePage` can repaint any page in any brand.
//      Because The Baldwin's values are the drawn colours, its pages come out exactly as drawn (test/theme.test.mjs).
//   4. Layouts shared by every brand (the cinematic hero on dish, cocktail and lesson pages) are built in drawn colours
//      and roles here, then painted by the brand like everything else.
// The coded screens (admin, Team Chat, My Path, quizzes…) read the same roles as CSS variables (`--c-*`, `--font-*`), set
// on <html> from these objects, alongside the older palette tokens in styles.css.
import type { FNode } from '../components/FigmaNode';
import { mix, ratio, bestOn, validSpec, HEADING_SCALE, type LookSpec } from './lookspec.ts';

/** Every look (Nov 17: looks per store, Testa Barra and J.Baldwin's added). The same ids as server/looks.mjs LOOKS; a look's
 *  paint is its THEMES entry below. test/store-looks.test.mjs checks the two lists match.
 *  Nov 22 (Your Look from your website): a look made from a restaurant's website is data, 'look-<id>', its paint built by
 *  `themeFromSpec` from the spec the server sends (registerLook). The hand-built looks stay in THEMES, unchanged. */
export const BRAND_IDS = ['baldwin', 'mise', 'testabarra', 'jbaldwins'] as const;
export type BuiltIn = typeof BRAND_IDS[number];
export type Brand = BuiltIn | `look-${number}`;
export const isDataBrand = (b: unknown): b is `look-${number}` => typeof b === 'string' && /^look-\d{1,9}$/.test(b);
/** Data looks' specs and their paint (see "Looks as data" below). */
const DATA_SPECS = new Map<string, LookSpec>();
const DATA_THEMES = new Map<string, Theme>();

/* ── Which brand is on screen ─────────────────────────────────────────────────────────────────────────────────────────
 * Nov 11: the brand is the company's look, sent with the session. Nov 16 (Tommy: "custom brand is an upgraded tier"): Mise
 * is every company's look; a custom look (The Baldwin's) comes with the Custom Brand plan, and the server decides which
 * look a company is drawn in (server/looks.mjs). Signed out it's Mise, the platform's front door. The last signed-in look
 * is remembered on the device, so a custom-look restaurant's loading screen doesn't flash Mise before the session loads.
 * `?brand=mise|baldwin` is kept as a dev override for this tab only (sessionStorage), so it can never stick to someone's
 * real account. Nov 17: the look is the store's (a store can wear its own look; server/looks.mjs lookOfStore). */
const OVERRIDE = 'brand-override';
const LAST = 'look';
const isBuiltIn = (b: unknown): b is BuiltIn => (BRAND_IDS as readonly unknown[]).includes(b);
const isBrand = (b: unknown): b is Brand => isBuiltIn(b) || isDataBrand(b);
/** A look id from the server (anything unknown is Mise, the platform's own look). */
export const asBrand = (b: unknown): Brand => (isBrand(b) ? b : 'mise');
const LAST_SPEC = 'look-spec'; // a data look's paint, kept with its id so the loading screen doesn't flash Mise
let fromSession: Brand = (() => {
  try {
    const b = asBrand(localStorage.getItem(LAST));
    if (!isDataBrand(b)) return b;
    const spec = JSON.parse(localStorage.getItem(LAST_SPEC) || 'null');
    return spec && validSpec(spec) ? (DATA_SPECS.set(b, spec), b) : 'mise';
  } catch { return 'mise'; }
})();
/** Nov 22: Your Look's live preview (an iframe of Home at ?look-preview=<id>, src/admin/yourlook.tsx): that tab only, in
 *  memory, never stored. */
let fromPreview: Brand | null = null;
let fromPage: Brand | null = null; // a public page that has its own look (the Mise demo picker at /demo/mise)
const inBrowser = typeof document !== 'undefined';
try {
  localStorage.removeItem('brand'); // the old device-wide switch (Nov 10) is retired
  const q = new URLSearchParams(location.search).get('brand');
  if (isBrand(q)) sessionStorage.setItem(OVERRIDE, q);
} catch { /* private mode, or not in a browser */ }
function override(): Brand | null {
  try { const v = sessionStorage.getItem(OVERRIDE); return isBuiltIn(v) ? v : null; } catch { return null; }
}
/** The look to draw right now. Read it while rendering (it changes when someone signs in or a demo starts). */
export function currentBrand(): Brand {
  return fromPreview || override() || fromPage || fromSession;
}
/** The signed-in company's brand (session.tsx sets it on every /api/me). `spec`: a data look's paint (Nov 22). */
export function setSessionBrand(b: string | null | undefined, spec?: unknown, glass?: boolean) {
  fromSession = asBrand(b);
  if (typeof glass === 'boolean' && glass !== glassOn) { glassOn = glass; try { localStorage.setItem(GLASS_KEY, glass ? '1' : '0'); } catch { /* private mode */ } } // Dec 4: the company's Your Look switch
  if (isDataBrand(fromSession)) { if (spec) registerLook(fromSession, spec, { quiet: true }); else void ensureLook(fromSession); }
  try {
    if (b) localStorage.setItem(LAST, fromSession); else localStorage.removeItem(LAST);
    if (isDataBrand(fromSession) && DATA_SPECS.has(fromSession)) localStorage.setItem(LAST_SPEC, JSON.stringify(DATA_SPECS.get(fromSession))); else localStorage.removeItem(LAST_SPEC);
  } catch { /* private mode */ }
  apply();
}
/** A signed-out page with its own look (null = follow the session). */
export function setPageBrand(b: Brand | null) { fromPage = b; apply(); }

/* ── 1. Roles ──────────────────────────────────────────────────────────────────────────────────────────────────────── */

/** Colour roles. A role can have tone steps where The Baldwin's drawings use more than one shade for it (four washes,
 *  three hairlines); a brand with fewer shades lists fewer, and the last one covers the rest. */
export type ColorRole =
  | 'page' | 'card' | 'wash' | 'line'                                  // light surfaces and hairlines
  | 'ink' | 'inkMuted' | 'accentText'                                   // type on light
  | 'inverse' | 'inverseRaised' | 'inverseChip' | 'inverseLine'          // the dark panel ("watch = dark") and what sits on it
  | 'onInverse' | 'onInverseMuted' | 'onInverseLabel' | 'accentOnDark'  // type on dark
  | 'accent' | 'onAccent' | 'danger' | 'onDanger'                        // the accent fill, the allergen/warning fill
  // Nov 17 (Testa Barra, J.Baldwin's): the accent fill where it sits on a light surface (a progress bar on a card, a badge).
  // Chartreuse and gold disappear on light (1.1:1, 2.1:1), so those looks use their deep accent there. The Baldwin and Mise
  // use their accent on light too, so for them these are the accent's own values and nothing changes.
  | 'accentOnLight' | 'onAccentOnLight'
  | 'placeholder'                                                        // Nov 17: the beige "photo to come" panel
  | 'edgeStrong' | 'edgeMuted' | 'edgeSoft' | 'outlineOnDark'            // outlines
  | 'button' | 'onButton' | 'buttonOnDark' | 'onButtonOnDark'            // the main button, on light and on a dark panel
  | 'new' | 'onNew' | 'tape' | 'onTape'                                  // "New" status, the taped note
  | 'dataUsed' | 'dataWasted'                                            // chart marks (Nov 12, Prep reports): what got used, what got tossed
  | 'focus' | 'focusBand';                                              // the keyboard focus ring: the accent, and the band beside it
export type Colors = Record<ColorRole, string | string[]>;

/** Type roles. `z` set = the role has its own size; unset = the size the page was drawn at. */
export type TypeRole = 'pageTitle' | 'cardTitle' | 'sectionHeading' | 'cardHeading' | 'smallHeading' | 'label' | 'body' | 'accent';
/** `scale` (Nov 17): the drawn size times this (Bebas Neue is condensed, so Testa Barra's headings draw 1.26× bigger, as
 *  in its Figma Home 734:1085); used when `z` isn't set. `ls` replaces the drawn tracking. */
export type TypeSpec = { ff: string; fs?: string; z?: number; scale?: number; lh?: string; ls?: string; case: 'upper' | 'title' | 'as-is';
  /** Dec 2: the face's average letter width in em, for fitting a page title's longest word (unset: 0.5, DM Serif Display) */
  em?: number };

export type Theme = {
  brand: Brand;
  colors: Colors;
  type: Record<TypeRole, TypeSpec>;
  /** The accent line above a hero title: The Baldwin's script line, or Mise's one taped note per screen. Other script
   *  lines: kept (script) or dropped, with an editable one shown as a label so Edit Mode still offers it (tape). */
  accentLine: 'script' | 'tape';
  /** The sidebar and phone-bar logo (null = the logo drawn in the sidebar). */
  logo: { src: string; alt: string; w: number; h: number; phoneH: number; crop?: Crop } | null;
  /** The file in the drawn sidebar's logo slot when `logo` is null (Nov 16): a custom look's own logo. The file is the
   *  account's, on the volume (server/account.mjs), so the build's sidebar carries the slot with no image in it. */
  drawnLogo?: { src: string; alt: string; w?: number; h?: number; crop?: Crop; plate?: string };
  /** The look's logo everywhere else it shows (Nov 17): the phone bar, the admin, the sign-in screens, Privacy/Terms/Help
   *  and the certificate band. `barH`: its height on the phone bar. `crop`: the artwork inside the file (see Crop). */
  mark: { src: string; alt: string; barH: number; crop?: Crop; plate?: string }; // plate (Nov 22): a light logo's backing on dark
  /** Nov 18 (Mise rebrand): the logo for big moments only, the certificate band (and the sign-in screens until Nov 24,
   *  now `signIn` below) (Mise: the Mise Academy lockup, "academy" on blue tape). Unset: `mark` everywhere (every custom look). */
  hero?: { src: string; alt: string; crop: Crop };
  /** Nov 24 (Figma 09 · Idea Board, section 51, "H8 · Ready for service.", 1025:4310 / 1027:4434; Tommy picked it): the
   *  sign-in photo side's title card and the plain logo above it (Mise: the mise lockup, not Mise Academy; Tommy: "Academy
   *  is a feature"). Unset: its mark, with the same H8 words (every custom look). */
  signIn?: { logo: { src: string; alt: string } };
  /** The tab and home-screen icon (Nov 17): /icons/<icon>-<size>.png. Unset: The Baldwin's way (its store's own icon, or
   *  the store's initial). */
  icon?: string;
  /** The demo tag's paint under the sidebar logo (Nov 9): the tint, its strength, the tag's ink and the line's ink. */
  demoPill: { tint: string; tintO: number; ink: string; muted: string };
  /** Nov 17: the coded screens (admin, My Path, Team Chat, quizzes…) were written in The Baldwin's paint, with Mise's
   *  overrides under .brand-mise. 'roles' = this look paints them from its roles instead (the `look-roles` class on <html>,
   *  styles.css, and the palette tokens from `legacyTokens`), so a new look needs no CSS of its own. */
  coded: 'baldwin' | 'mise' | 'roles';
  /** The active sidebar item: the drawn highlight, a quiet tint of the panel's ink, or (Nov 21, Mise A2) a soft accent
   *  tint with a solid bar flush left (`navActive`). */
  activeNav: 'drawn' | 'tint' | 'bar';
  /** Nov 21 (Mise A2, Figma 940:1522): one solid accent button per screen, the screen's main action (`primaryOf`), with
   *  its pressed shade; every other filled button stays the look's button. Unset: the drawn buttons (every other look). */
  primary?: { fill: string; ink: string; pressed: string };
  /** Nov 21 (Mise A2): the active nav item, a tint of `tint` at `tintO` over the panel and a `bar`-coloured 3 px bar. */
  navActive?: { tint: string; tintO: number; bar: string };
  /** Nov 21 (Mise A2): progress bars, on light surfaces and on the panel (drawn in the accent). Unset: as drawn. */
  progress?: { onLight: string; onDark: string };
  /** Nov 21 (Mise A2): a control drawn in the dark panel's colour on a light surface (a small button, a chip, a step
   *  number) is filled with this instead, so the panel can be softer than the ink. Unset: the panel colour, as drawn. */
  control?: string;
  /** Nov 21 (Mise A2): the sidebar's counts on their chip, and the unread count (Team Chat) on the tape. Unset: as drawn. */
  sidebarCounts?: { chip: string; unread: string; onUnread: string };
  /** Nov 21 (Mise A2): "new" tags (Home's What's New: NEW DISH, UPDATED…) are filled in the look's `new` colour, not
   *  outlined. Unset: as drawn. */
  newTags?: boolean;
  /** Nov 22 (looks as data): the tab and home-screen icon as one file (the site's own icon), and the photo on the sign-in
   *  screens. Unset for the hand-built looks (their icons are /icons/<icon>-<size>.png; sign-in keeps the bartender). */
  iconSrc?: string;
  photo?: string;
  /** Brand rules that aren't a colour or a face. Mise: text on a shaded photo is always light ink; a video's channel
   *  line is muted, not the accent (deep fig is for things that need attention). */
  photoTextLight: boolean;
  quietVideoCaptions: boolean;
  /** Dec 2 (Espresso Glass, Mise only; spec "(C) Mise — Brand System · Espresso Glass (Dec 2 2026)", Figma app file
   *  YEaa2NZIPbFqldCyUxrIEi 1111:155 + 1108:127): the look is light first and its surfaces are frosted glass. Drawn cards,
   *  buttons and chips are marked `gl` (styles.css `.glass`), and the dark panels the pages were drawn with turn into light
   *  glass with ink type, except where a photo sits behind the words (the dish, drink, wine and lesson heroes, Home's
   *  Tonight's focus), which stay dark with light type. `fill`: the glass's white over the page; `photo`: over a photo.
   *  Unset: as drawn (every other look). */
  glass?: { fill: number; photo: number; raised: string; chip: string;
    /** Dec 4 (liquid glass for every look, Tommy: "we also need to give the liquid glass look to the custom brands"): the
     *  glass's tint (unset: white, Mise), and `own`: a look that keeps its own paint under the glass (its button colour,
     *  its faces, its accent type, its dark sidebar). Only Mise leaves `own` unset. */
    tint?: string; own?: boolean };
  /** Dec 2 (Espresso Glass): the "moment title", the name at the top of a dish, house cocktail, classic, wine, bottle or
   *  lesson page, in its own face (Instrument Serif Italic). Unset: the page title (every other look). */
  moment?: TypeSpec;
  /** Dec 2 (Espresso Glass): numbers on their own (money, prices, counts, times, "5 of 116") in their own face (Geist
   *  Mono). Unset: as drawn. */
  numbers?: TypeSpec;
  /** Dec 2 (Espresso Glass dark mode, Mise only): this paint is the dark one. Its drawn pages are the light paint run
   *  through `darken` (one table, below), its role colours and logo are its own. Unset: a light paint. */
  dark?: boolean;
  /** Dec 4 (light / dark for every look): a dark paint's light paint. Its drawn pages are the light paint run through
   *  `darkenLook` (a table built from the two paints' roles). Unset: Mise's dark (its own table, `darken`). */
  lit?: Theme;
  /** Dec 4 (Tommy, on The Baldwin's admin Home: "can you fix header h1 h2 h3 etc sizing"): a custom look's one type scale,
   *  [desktop, phone] in px per role: page title, card title (a big title in a card), section heading, card heading, and the
   *  script line above the page title / above any other heading. Same role, same size, on every screen, drawn or coded
   *  (styles.css reads them as --h-*). Unset: as drawn (Mise has its own sizes in `type`). */
  heads?: Heads;
};
export type Heads = { pt: [number, number]; ct: [number, number]; sh: [number, number]; ch: [number, number]; sx: [number, number]; s: [number, number]; em: number; weight: string };
/** The artwork's box inside a logo file whose PNG carries transparent margins (Testa Barra's wordmark): [x, y, w, h] of
 *  the artwork and the file's own [w, h], in pixels. The file is never changed: CSS shows that box (uniform scale only). */
export type Crop = [number, number, number, number, number, number];

/* ── 2. The brands ─────────────────────────────────────────────────────────────────────────────────────────────────── */

const ARCHIVO = 'Archivo';
/** The plain mise lockup for dark backgrounds (Figma Lockup/Mise, Theme=Dark) and its artwork box: the file keeps the
 *  component's clear space above and below (255 × 148), the art is 240.7 × 65.3 inside it. */
export const MISE_ON_DARK = '/img/mise-brand/mise-dark.svg';
export const MISE_ON_LIGHT = '/img/mise-brand/mise-light.svg';
export const MISE_CROP: Crop = [0, 41.3, 240.7, 65.4, 255, 148];
/** The Mise Academy lockup for light backgrounds (Lockup/Mise Academy, Theme=Light; 295 × 152) and its artwork box. */
export const MISE_ACADEMY_LIGHT_CROP: Crop = [0, 23, 270.6, 83.3, 295, 152]; // measured like the dark one (its art 263.1 × 80.9 from y 25)
/** Testa Barra's and J.Baldwin's accent-line face, a stand-in for TAN Grandeur (see FONTS). One place to swap it. */
const ACCENT_FACE = 'Gilda Display';
export const THEMES: Record<Brand, Theme> = {
  /* The Baldwin: espresso, cream and copper; Archivo ExtraBold caps titles; a Pinyon Script line above them. */
  baldwin: {
    brand: 'baldwin',
    colors: {
      page: '#F2EEE7', card: '#FBF9F5', wash: ['#F3EEE6', '#EFE3D3', '#F1EADF', '#EEF0E6'], line: ['#E4DCCF', '#DDD3C5', '#CFC5B6', '#B8AFA3'],
      ink: '#1E1C1A', inkMuted: ['#5E574F', '#6B645B', '#4A443D', '#A39B90', '#B8AFA3'], accentText: ['#8A5A3A', '#C49A6C'],
      inverse: '#1E1C1A', inverseRaised: ['#2A2724', '#3F3A35'], inverseChip: '#34302C', inverseLine: ['#3A3632', '#4A443D'],
      onInverse: ['#F2EEE7', '#EDE6DC', '#1E1C1A'], onInverseMuted: ['#E2DACF', '#D9D1C6', '#CFC6BA'], onInverseLabel: '#B8AFA3', accentOnDark: ['#C49A6C', '#8A5A3A'],
      accent: ['#C49A6C', '#8A5A3A'], onAccent: ['#1E1C1A', '#FFFFFF', '#F2EEE7'], danger: '#8E2F24', onDanger: '#FFFFFF',
      edgeStrong: ['#8A5A3A', '#1E1C1A'], edgeMuted: '#6B645B', edgeSoft: '#A39B90', outlineOnDark: '#8A8178',
      button: '#C49A6C', onButton: '#1E1C1A', buttonOnDark: '#C49A6C', onButtonOnDark: '#1E1C1A',
      new: '#E7E2F0', onNew: '#4B3F6B', tape: '#C49A6C', onTape: '#1E1C1A',
      // Prep reports (Nov 12): espresso-copper for used, a warm terracotta for wasted. Checked with the dataviz validator
      // on the card: ΔE 18.4 normal vision, 13.8 protan; 6.7:1 and 3.4:1 against the card.
      dataUsed: '#7A4E31', dataWasted: '#D06A4C',
      // Focus ring (Nov 12, accessibility scan): copper with an espresso band. Copper alone is 2.2:1 on cream; the band is
      // 14.7:1 on cream and 16.2:1 on the card, and copper is 6.6:1 on the espresso sidebar, so one tone passes 3:1 everywhere.
      focus: '#C49A6C', focusBand: '#1E1C1A',
      accentOnLight: ['#C49A6C', '#8A5A3A'], onAccentOnLight: ['#1E1C1A', '#FFFFFF', '#F2EEE7'], // = accent, onAccent
      placeholder: '#E7DECF',
    },
    type: {
      pageTitle: { ff: ARCHIVO, fs: 'ExtraBold', case: 'upper' },
      cardTitle: { ff: ARCHIVO, fs: 'ExtraBold', case: 'upper' },
      sectionHeading: { ff: ARCHIVO, fs: 'ExtraBold', case: 'upper' },
      cardHeading: { ff: ARCHIVO, fs: 'ExtraBold', case: 'upper' },
      smallHeading: { ff: ARCHIVO, fs: 'ExtraBold', case: 'upper' },
      label: { ff: ARCHIVO, case: 'as-is' },
      body: { ff: ARCHIVO, case: 'as-is' },
      accent: { ff: 'Pinyon Script', fs: 'Regular', case: 'as-is' },
    },
    accentLine: 'script',
    logo: null,
    drawnLogo: { src: '/img/01f36254e089.png', alt: 'The Baldwin' }, // its official logo, white (Baldwin Restaurant Group's account files)
    mark: { src: '/img/logo-white.png', alt: 'The Baldwin', barH: 28 }, // the same logo (account files)
    demoPill: { tint: '#C49A6C', tintO: .24, ink: '#EBD2B2', muted: '#B8AFA3' },
    coded: 'baldwin',
    activeNav: 'drawn',
    photoTextLight: false,
    quietVideoCaptions: false,
  },
  /* Mise: Espresso Glass (Dec 2, Tommy: "yes that is what i was looking for" + "Do it."; spec "(C) Mise — Brand System ·
   * Espresso Glass (Dec 2 2026)", Figma app file YEaa2NZIPbFqldCyUxrIEi: brand guide 1111:155, components 1108:127, variables
   * `Espresso · Color` Light). Light first: a daylight page, frosted white glass for cards, bars and controls, one action
   * colour (fig #B0372F, the screen's main button and active states) and one progress colour (signal #2F6DB0: progress,
   * live, links, "new"). Type: one serif, Instrument Serif Italic, for page titles and for the moment title (the name of
   * the thing a page is about: a dish, drink, wine, bottle or lesson); Geist for everything read fast (headings, names,
   * body, buttons), Geist Mono for labels and numbers, Reenie Beanie for the one hand-written note. Replaces the Nov 18
   * type (DM Serif Display, Archivo, DM Mono) and the Nov 21 A2 colours.
   * The dark panel roles below are for photo moments only (heroes with a photo, where the type sits on a dark scrim); every
   * other drawn dark panel becomes light glass (`glass`, see walk). Logo: plain "mise" (Tommy's garlic + fig, Sauce TM
   * outlined), its light-background version now the bars are light; the Mise Academy lockup for big moments. */
  mise: {
    brand: 'mise',
    colors: {
      page: '#F4F1ED', card: '#FFFFFF', wash: '#EFECE8', line: '#E2DFDB', // line = ink 8% on the page
      ink: '#151211', inkMuted: '#6B625A', accentText: '#2F6DB0', // muted 5.3:1 on the page; links and "live" in signal (4.7:1)
      // Photo moments (the heroes): the espresso dark, its raised step, chips and lines; light type on it
      inverse: '#121011', inverseRaised: ['#1E1A18', '#121011'], inverseChip: '#2A2522', inverseLine: '#3A3430',
      onInverse: '#F5F1EC', onInverseMuted: '#C9C0B7', onInverseLabel: '#C9C0B7', accentOnDark: '#C9C0B7',
      accent: '#B0372F', onAccent: '#FFFFFF',
      // Allergens (Dec 2, Tommy: "allergens must always be clearly visible", "Do a glassy red"): a deep red pill (88 % red
      // glass, solid without transparency), white capitals (6.2:1 or better on any light surface), kept apart from the fig
      danger: '#8E2F24', onDanger: '#FFFFFF',
      edgeStrong: '#151211', edgeMuted: '#6B625A', edgeSoft: '#A39A92', outlineOnDark: '#8A8179',
      // other filled buttons are Glass (white, ink label; styles.css draws the frost); on a photo moment, light glass
      button: '#FFFFFF', onButton: '#151211', buttonOnDark: '#F5F1EC', onButtonOnDark: '#151211',
      // "new" is signal, white type (5.1:1)
      new: '#2F6DB0', onNew: '#FFFFFF', tape: '#7BA5CB', onTape: '#151211', // the hand-written note keeps its torn blue tape
      // Prep reports: muted ink for used, fig for wasted (both ≥ 3:1 on white)
      dataUsed: '#5F574F', dataWasted: '#B0372F',
      // Focus ring: signal (Figma Button State=Focus: 2 px #2F6DB0) with a white band, 3:1 on glass, the page and photos
      focus: '#2F6DB0', focusBand: '#FFFFFF',
      accentOnLight: '#B0372F', onAccentOnLight: '#FFFFFF', // = accent, onAccent
      placeholder: '#E9E5E0',
    },
    type: {
      // Dec 2 (Tommy, final): page titles are Instrument Serif Italic too, about 112 % of the old DM Serif Display size
      // (72, 100 %, −1 %): one serif for page titles and moment titles. `scale` sizes the sign-in's "Ready for service."
      pageTitle: { ff: 'Instrument Serif', fs: 'Italic', z: 72, lh: '100%', ls: '-1%', case: 'title', em: 0.4, scale: 1.12 },
      cardTitle: { ff: 'Geist', fs: 'SemiBold', z: 30, lh: '110%', ls: '-2%', case: 'title' },
      sectionHeading: { ff: 'Geist', fs: 'SemiBold', z: 24, lh: '120%', ls: '-1.5%', case: 'title' },
      cardHeading: { ff: 'Geist', fs: 'SemiBold', z: 19, lh: '125%', ls: '-1%', case: 'title' },
      smallHeading: { ff: 'Geist', fs: 'SemiBold', case: 'title' },
      label: { ff: 'Geist Mono', fs: 'Medium', ls: '12%', case: 'as-is' },
      body: { ff: 'Geist', case: 'as-is' },
      accent: { ff: 'Reenie Beanie', fs: 'Regular', z: 26, lh: '100%', case: 'as-is' },
    },
    moment: { ff: 'Instrument Serif', fs: 'Italic', z: 72, lh: '100%', ls: '-1%', case: 'title', em: 0.4 },
    numbers: { ff: 'Geist Mono', case: 'as-is' },
    glass: { fill: 0.46, photo: 0.74, raised: '#F4F1ED', chip: '#ECE8E4' }, // Dec 4: 0.62 → 0.46, so the page's light shows through (liquid glass)
    accentLine: 'tape',
    logo: { src: MISE_ON_LIGHT, alt: 'Mise', w: 136, h: 37, phoneH: 28, crop: MISE_CROP },
    mark: { src: MISE_ON_LIGHT, alt: 'Mise', barH: 28, crop: MISE_CROP },
    hero: { src: '/img/mise-brand/mise-academy-light.svg', alt: 'Mise Academy', crop: MISE_ACADEMY_LIGHT_CROP },
    signIn: { logo: { src: MISE_ON_DARK, alt: 'Mise' } }, // the sign-in title card sits on the photo
    icon: 'mise',
    // the DEMO tag: fig at 14% on the glass bar, deep fig type
    demoPill: { tint: '#B0372F', tintO: .14, ink: '#8E2C26', muted: '#6B625A' },
    coded: 'mise',
    // the active item: a fig pill at 14% (Figma Tab item Active=Yes), ink label; no bar
    activeNav: 'bar',
    navActive: { tint: '#B0372F', tintO: .14, bar: 'transparent' },
    // one solid fig button per screen, white label (5.9:1), pressed = fig with 14% black (Figma State=Pressed)
    primary: { fill: '#B0372F', ink: '#FFFFFF', pressed: '#972F28' },
    progress: { onLight: '#2F6DB0', onDark: '#8FB8E3' }, // signal; the light signal on a photo moment (9.1:1 on espresso)
    control: '#151211', // a selected chip or small dark control is Ink (Figma: the selected "Mains" filter)
    sidebarCounts: { chip: '#EFECE8', unread: '#2F6DB0', onUnread: '#FFFFFF' },
    newTags: true,
    photoTextLight: true,
    quietVideoCaptions: true,
  },
  /* Testa Barra (Nov 17, Figma 09 · Proposals → 33: brand sheet 736:1085, Home 734:1085; from testabarra.com): navy panels,
   * chartreuse only on navy, blush light surfaces, deep coral for links, tags, allergens and accents on light. Bebas Neue
   * headings (after the condensed wordmark; the site's TAN Grandeur is licensed), Archivo labels and body, Gilda Display
   * for the accent line (a free stand-in for TAN Grandeur). Its own white wordmark, the only version the site has. */
  testabarra: {
    brand: 'testabarra',
    colors: {
      page: '#F7EDEA', card: '#FDF9F8', wash: ['#F9EEEB', '#F5E0DC', '#F7E8E4', '#F4ECEA'], line: ['#EDDCD7', '#E3CCC6', '#D6BDB6', '#B4BAC8'],
      ink: '#0E1525', inkMuted: ['#4A5570', '#5A647C', '#3C475F', '#7D869A', '#B4BAC8'], accentText: ['#B23A32', '#B23A32'],
      inverse: '#1F2A44', inverseRaised: ['#283350', '#3C475F'], inverseChip: '#3C475F', inverseLine: ['#34405C', '#4A5570'],
      onInverse: ['#FFFFFF', '#F5E0DC', '#0E1525'], onInverseMuted: ['#E1E4EB', '#D6DAE3', '#C9CEDA'], onInverseLabel: '#B4BAC8', accentOnDark: ['#DFFF00', '#DFFF00'],
      accent: ['#DFFF00', '#DFFF00'], onAccent: ['#0E1525', '#0E1525', '#0E1525'], danger: '#B23A32', onDanger: '#FFFFFF',
      accentOnLight: ['#B23A32', '#B23A32'], onAccentOnLight: ['#FFFFFF', '#FFFFFF', '#FFFFFF'], placeholder: '#F0DDD8',
      edgeStrong: ['#B23A32', '#0E1525'], edgeMuted: '#5A647C', edgeSoft: '#7D869A', outlineOnDark: '#8A93A6',
      button: '#1F2A44', onButton: '#FFFFFF', buttonOnDark: '#DFFF00', onButtonOnDark: '#0E1525',
      new: '#E7E2F0', onNew: '#4B3F6B', tape: '#DFFF00', onTape: '#0E1525',
      dataUsed: '#1F2A44', dataWasted: '#B23A32',
      focus: '#B23A32', focusBand: '#FFFFFF',
    },
    type: {
      pageTitle: { ff: 'Bebas Neue', fs: 'Regular', scale: 1.26, ls: '1%', case: 'upper' },
      cardTitle: { ff: 'Bebas Neue', fs: 'Regular', scale: 1.26, ls: '1%', case: 'upper' },
      sectionHeading: { ff: 'Bebas Neue', fs: 'Regular', scale: 1.26, ls: '1%', case: 'upper' },
      cardHeading: { ff: 'Bebas Neue', fs: 'Regular', scale: 1.26, ls: '1%', case: 'upper' },
      smallHeading: { ff: 'Bebas Neue', fs: 'Regular', scale: 1.26, ls: '1%', case: 'upper' },
      label: { ff: ARCHIVO, ls: '16%', case: 'as-is' },
      body: { ff: ARCHIVO, case: 'as-is' },
      accent: { ff: ACCENT_FACE, fs: 'Regular', lh: '115%', case: 'as-is' }, // same sizes as the script it replaces (Figma 734:1187)
    },
    accentLine: 'script',
    logo: null,
    // testa_barra_white.webp (1200 × 600, testabarra.com), its transparent margins left in the file and cropped by CSS
    drawnLogo: { src: '/img/looks/testabarra-wordmark-white.webp', alt: 'Testa Barra', w: 164, h: 39.4, crop: [36, 165, 1129, 271, 1200, 600] },
    mark: { src: '/img/looks/testabarra-wordmark-white.webp', alt: 'Testa Barra', barH: 24, crop: [36, 165, 1129, 271, 1200, 600] },
    icon: 'testabarra',
    demoPill: { tint: '#DFFF00', tintO: .18, ink: '#F2FF99', muted: '#B4BAC8' },
    coded: 'roles',
    activeNav: 'drawn',
    photoTextLight: false,
    quietVideoCaptions: false,
  },
  /* J.Baldwin's (Nov 17, Figma 09 · Proposals → 33: brand sheet 737:1085, Home 735:1085; from
   * jbaldwins.com): near-black panels, gold only on dark, cream light surfaces, the logo's burgundy J for links, tags,
   * allergens and accents on light. Cinzel headings (after the Roman wordmark; the site's TAN Grandeur is licensed),
   * Montserrat labels and body (the site's own web font), Gilda Display for the accent line (a stand-in for TAN Grandeur). */
  jbaldwins: {
    brand: 'jbaldwins',
    colors: {
      page: '#F3E9DA', card: '#FBF1E3', wash: ['#F7EEE1', '#EFE3D0', '#F2E8DA', '#F1EBDF'], line: ['#E7DCCB', '#D9D1C2', '#C9BFAE', '#9A9282'],
      ink: '#0B0A08', inkMuted: ['#5C554A', '#6B6457', '#3A352D', '#857D70', '#9A9282'], accentText: ['#860028', '#860028'],
      inverse: '#0B0A08', inverseRaised: ['#1A1814', '#23211E'], inverseChip: '#3A352D', inverseLine: ['#2A2722', '#3A352D'],
      onInverse: ['#FBF1E3', '#F3E8D6', '#0B0A08'], onInverseMuted: ['#E6DDCD', '#D9D1C2', '#C2BAA8'], onInverseLabel: '#9A9282', accentOnDark: ['#C9A455', '#C9A455'],
      accent: ['#C9A455', '#C9A455'], onAccent: ['#0B0A08', '#0B0A08', '#0B0A08'], danger: '#860028', onDanger: '#FFFFFF',
      accentOnLight: ['#860028', '#860028'], onAccentOnLight: ['#FFFFFF', '#FFFFFF', '#FFFFFF'], placeholder: '#EADFCB',
      edgeStrong: ['#860028', '#0B0A08'], edgeMuted: '#6B6457', edgeSoft: '#857D70', outlineOnDark: '#857D70',
      button: '#0B0A08', onButton: '#FBF1E3', buttonOnDark: '#C9A455', onButtonOnDark: '#0B0A08',
      new: '#E7E2F0', onNew: '#4B3F6B', tape: '#C9A455', onTape: '#0B0A08',
      dataUsed: '#8A6B22', dataWasted: '#860028',
      focus: '#860028', focusBand: '#FBF1E3',
    },
    type: {
      pageTitle: { ff: 'Cinzel', fs: 'Bold', scale: 0.84, ls: '2%', case: 'upper' },
      cardTitle: { ff: 'Cinzel', fs: 'Bold', scale: 0.84, ls: '2%', case: 'upper' },
      sectionHeading: { ff: 'Cinzel', fs: 'Bold', scale: 0.94, ls: '2%', case: 'upper' },
      cardHeading: { ff: 'Cinzel', fs: 'Bold', scale: 0.94, ls: '2%', case: 'upper' },
      smallHeading: { ff: 'Cinzel', fs: 'Bold', scale: 0.94, ls: '2%', case: 'upper' },
      label: { ff: 'Montserrat', ls: '12%', case: 'as-is' },
      body: { ff: 'Montserrat', case: 'as-is' },
      accent: { ff: ACCENT_FACE, fs: 'Regular', lh: '115%', case: 'as-is' }, // same sizes as the script it replaces (Figma 734:1187)
    },
    accentLine: 'script',
    logo: null,
    // JBALDWINSLOGO_white.webp (1248 × 463, jbaldwins.com): 12 px of transparent margin under the artwork, cropped by CSS
    drawnLogo: { src: '/img/looks/jbaldwins-logo-white.webp', alt: 'J.Baldwin’s', w: 164, h: 59.3, crop: [0, 0, 1248, 451, 1248, 463] },
    mark: { src: '/img/looks/jbaldwins-logo-white.webp', alt: 'J.Baldwin’s', barH: 32, crop: [0, 0, 1248, 451, 1248, 463] },
    icon: 'jbaldwins',
    demoPill: { tint: '#C9A455', tintO: .24, ink: '#EAD7A6', muted: '#9A9282' },
    coded: 'roles',
    activeNav: 'drawn',
    photoTextLight: false,
    quietVideoCaptions: false,
  },
};

/* ── Mise dark mode (Dec 2, Tommy: "I still like there to be a dark mode / light mode option, maybe a button") ────────────
 * Mise only, chosen with the theme toggle (src/components/ThemeToggle.tsx) and kept on the device (localStorage
 * `mise-theme`; public/theme-init.js applies it before the first paint). Values from the spec's Dark column (Figma
 * variables `Espresso · Color`, mode Dark): espresso page #121011, raised #1E1A18, text #F5F1EC, muted #A79E95 (#C9C0B7 on
 * glass over photos), fig #C2453C as fills only with white labels, signal #8FB8E3, glass white 8–16 %, lines white 11 %.
 * Allergens stay glassy red. Photo moments are already dark and stay as they are. */
export const MISE_THEME_KEY = 'mise-theme';
let miseDark = (() => { try { return localStorage.getItem(MISE_THEME_KEY) === 'dark'; } catch { return false; } })();
/** The Mise look's mode on this device. */
export const miseMode = (): 'light' | 'dark' => (miseDark ? 'dark' : 'light');
/** Switch the Mise look to light or dark (kept on this device). Other looks never change. */
export function setMiseMode(m: 'light' | 'dark') {
  miseDark = m === 'dark';
  try { localStorage.setItem(MISE_THEME_KEY, m); } catch { /* private mode: this visit only */ }
  apply();
}
const ML = THEMES.mise;
export const MISE_DARK: Theme = {
  ...ML,
  dark: true,
  colors: {
    ...ML.colors,
    page: '#121011', card: '#1E1A18', wash: '#221F1E', line: '#2C2A2B', // line = white 11 % on the page
    ink: '#F5F1EC', inkMuted: '#A79E95', accentText: '#8FB8E3',
    accent: '#C2453C', onAccent: '#FFFFFF', accentOnLight: '#C2453C', onAccentOnLight: '#FFFFFF',
    edgeStrong: '#F5F1EC', edgeMuted: '#A79E95', edgeSoft: '#6B625A',
    button: '#FFFFFF', onButton: '#F5F1EC',
    new: '#8FB8E3', onNew: '#121011',
    dataUsed: '#A79E95', dataWasted: '#C2453C',
    focus: '#8FB8E3', focusBand: '#121011',
    placeholder: '#2A2522',
  },
  logo: { ...ML.logo!, src: MISE_ON_DARK },
  mark: { ...ML.mark, src: MISE_ON_DARK },
  hero: { src: '/img/mise-brand/mise-academy-dark.svg', alt: 'Mise Academy', crop: [0, 25, 263.3, 81, 289, 150] },
  demoPill: { tint: '#C2453C', tintO: .26, ink: '#F6D3CE', muted: '#A79E95' },
  navActive: { tint: '#C2453C', tintO: .24, bar: 'transparent' },
  primary: { fill: '#C2453C', ink: '#FFFFFF', pressed: '#A63A32' },
  progress: { onLight: '#8FB8E3', onDark: '#8FB8E3' },
  control: '#F5F1EC',
  sidebarCounts: { chip: '#2A2725', unread: '#8FB8E3', onUnread: '#121011' },
  glass: { fill: 0.08, photo: 0.16, raised: '#1A1716', chip: '#2A2725' },
};
/** Dec 4: the Mise look for this device's mode, for the places that draw Mise whatever the company's look is (the HQ
 *  sidebar and phone bar, the demo picker): the logo version for dark backgrounds in dark mode, never a dark wordmark on
 *  espresso. The artwork is the existing export either way. */
export const miseThemeNow = (): Theme => (miseDark ? MISE_DARK : THEMES.mise);

/* The dark counterpart of each colour the light Mise paint gives a drawn page (a closed set: every drawn colour has a role,
 * test/espresso-glass.test.mjs lists them). Colours not listed are a picture's own (a wine's colour, a map) and stay.
 * Fills by their light value; type by contrast: of its light value and its dark twin, the one that reads better on the
 * background it really ends up on (a light chip keeps dark type, a flipped control gets ink). */
const DARK_FILL: Record<string, string> = {
  '#F4F1ED': '#1A1716', '#FFFFFF': '#1E1A18', '#EFECE8': '#221F1E', '#ECE8E4': '#2A2725', '#E2DFDB': '#2C2A2B', '#E9E5E0': '#2A2522',
  '#151211': '#F5F1EC', '#B0372F': '#C2453C', '#2F6DB0': '#8FB8E3', '#E7DECF': '#2A2522',
};
const DARK_TEXT: Record<string, string> = {
  '#151211': '#F5F1EC', '#1E1C1A': '#F5F1EC', '#6B625A': '#A79E95', '#5E574F': '#A79E95', '#857C71': '#A79E95', '#3A342E': '#D9D2CA',
  '#2F6DB0': '#8FB8E3', '#B0372F': '#F08C82', '#3F6A39': '#9FD4A8', '#2F5A2B': '#9FD4A8', '#2F5A2A': '#9FD4A8', '#8E3B22': '#E8A48C',
  '#6E4426': '#D9B08C', '#7D2416': '#F08C82', '#5F4307': '#E0C27A', '#FFFFFF': '#121011', '#F5F1EC': '#151211',
};
const DARK_STROKE: Record<string, string> = { '#E2DFDB': '#2C2A2B', '#151211': '#A79E95', '#B0372F': '#C2453C', '#5A534B': '#8A8179', '#8A8179': '#8A8179' };
const DARK_PAGE: [number, number, number] = [18, 16, 17];
const rgbOf = (hex: string): [number, number, number] => { const n = parseInt(hex.slice(1, 7), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const lumRgb = ([r, g, b]: [number, number, number]) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const contrastRgb = (a: [number, number, number], b: [number, number, number]) => { const [x, y] = [lumRgb(a), lumRgb(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** The light Mise paint of a drawn page, in the dark paint. A dark photo moment (a hero on the espresso dark, a photo with
 *  its shade) is already dark: it's left exactly as it is. */
export function darken(node: FNode, G: NonNullable<Theme['glass']> = MISE_DARK.glass!): FNode {
  const walkD = (n: FNode, under: [number, number, number]): FNode => {
    const fills = n.f || [];
    // a photo moment or a picture: as it is
    if (n.t !== 'T' && (fills.some((f) => f.img) || fills.some((f) => f.c && ['#121011', '#1E1A18'].includes(f.c.toUpperCase()) && (f.o ?? 1) === 1) && /^(Hero|Stats|Liquid)/.test(n.n || ''))) return n;
    if (n.t === 'T') {
      const out = { ...n };
      const pick = (hex: string) => {
        const H = hex.toUpperCase(); const alt = DARK_TEXT[H];
        const cands = [H, ...(alt ? [alt] : [])];
        let best = cands.reduce((a, b) => (contrastRgb(rgbOf(b), under) > contrastRgb(rgbOf(a), under) ? b : a));
        if (contrastRgb(rgbOf(best), under) < 4.5) best = contrastRgb(rgbOf('#F5F1EC'), under) >= contrastRgb(rgbOf('#151211'), under) ? '#F5F1EC' : '#151211';
        return best;
      };
      if (out.f) out.f = out.f.map((f) => (f.c ? { ...f, c: pick(f.c) } : f));
      if (out.segs) out.segs = out.segs.map((sg) => (sg[3] ? [sg[0], sg[1], sg[2], pick(sg[3])] as typeof sg : sg));
      return out;
    }
    const out: FNode = { ...n };
    let here = under;
    if (out.f) out.f = out.f.map((f) => {
      if (!f.c) return f;
      const H = f.c.toUpperCase();
      let c = DARK_FILL[H] ?? H; let o = f.o;
      if (H === '#FFFFFF' && o !== undefined && o < 1) { c = '#FFFFFF'; o = n.gl === 1 || n.gl === 2 || n.gl === 3 ? G.fill : Math.min(o, G.photo); } // glass: white at 8 %
      // a big light surface a drawing left in its own colour (a pale panel): the dark raised surface
      else if (!DARK_FILL[H] && (o ?? 1) === 1 && lumRgb(rgbOf(H)) > 0.6 && ((n.w || 0) * (n.h || 0) > 40000 || (n.w || 0) >= 300)) c = '#221F1E';
      const a = o ?? 1; const rgb = rgbOf(c);
      here = [0, 1, 2].map((i) => rgb[i] * a + here[i] * (1 - a)) as [number, number, number];
      return { ...f, c, ...(o !== undefined ? { o } : {}) };
    });
    if (out.st) { const H = out.st.toUpperCase(); out.st = DARK_STROKE[H] ?? (lumRgb(rgbOf(H)) > 0.5 && H !== '#FFFFFF' ? '#3A3633' : H); }
    if (out.c) out.c = out.c.map((c) => walkD(c, here));
    if (out.meta && (out.meta as { on?: FNode }).on) { const m = { ...(out.meta as { on?: FNode; off?: FNode }) }; if (m.on) m.on = walkD(m.on, under); if (m.off) m.off = walkD(m.off, under); out.meta = m as FNode['meta']; }
    return out;
  };
  return walkD(node, DARK_PAGE);
}

/* ── Liquid glass and light / dark for every look (Dec 4) ───────────────────────────────────────────────────────────────
 * Tommy, Dec 4: "we also need to give the liquid glass look to the custom brands", "switch option would be nice and a
 * light and dark mode button would be good too". Every look other than Mise (The Baldwin, Testa Barra, J.Baldwin's and
 * the looks made from a website) can wear the same liquid glass Mise wears, in its own paint: the glass is tinted from its
 * card colour, the page light comes from its accents, its main button keeps its colour (a capsule with the glass's rim),
 * its fonts, its logo and its dark sidebar stay (vault: Idea 54, app file 1119:5081). A company turns it off in Your Look
 * (companies.look_glass, server/yourlook.mjs); off = the look exactly as it was. And every look has the light / dark
 * button (ThemeToggle), its choice kept on the device per look. The hand-built THEMES entries never change: these are
 * paints made from them (`lookTheme`). */
const GLASS_KEY = 'look-glass';
let glassOn = (() => { try { return localStorage.getItem(GLASS_KEY) !== '0'; } catch { return true; } })();
/** Is the company's look wearing liquid glass (its Your Look switch; on unless turned off)? Mise always is. */
export const lookGlass = () => glassOn;
/** The company's switch (the session sets it; Your Look changes it). */
export function setLookGlass(on: boolean) {
  if (on === glassOn) return;
  glassOn = on;
  try { localStorage.setItem(GLASS_KEY, on ? '1' : '0'); } catch { /* private mode */ }
  apply();
}
/** The device's light / dark choice for a look: Mise's own key (since Dec 2), `look-theme:<look>` for the others. */
export const modeKey = (b: Brand) => (b === 'mise' ? MISE_THEME_KEY : 'look-theme:' + b);
const MODES = new Map<string, 'light' | 'dark'>();
export function lookMode(b: Brand = currentBrand()): 'light' | 'dark' {
  if (b === 'mise') return miseMode();
  if (!MODES.has(b)) { let m: 'light' | 'dark' = 'light'; try { if (localStorage.getItem(modeKey(b)) === 'dark') m = 'dark'; } catch { /* private mode */ } MODES.set(b, m); }
  return MODES.get(b)!;
}
/** Switch a look (the one on screen) to light or dark, kept on this device. */
export function setLookMode(m: 'light' | 'dark', b: Brand = currentBrand()) {
  if (b === 'mise') return setMiseMode(m);
  MODES.set(b, m);
  try { localStorage.setItem(modeKey(b), m); } catch { /* private mode: this visit only */ }
  apply();
}
const hexOk = (h: string) => /^#[0-9a-f]{6}$/i.test(h);
const L = (h: string) => lumRgb(rgbOf(h));
/** A colour pushed toward `to` until it reads at `min` on `bg` (or as far as it goes). */
function reach(c: string, bg: string, to: string, min: number) {
  for (let t = 0; t <= 1.0001; t += 0.05) { const x = mix(c, to, Math.min(1, t)); if (ratio(x, bg) >= min) return x; }
  return to;
}
const LIQUID = new WeakMap<Theme, Theme>();
/** A look under liquid glass: the same paint, with glass tinted from its card and its main button as the one solid action. */
export function liquidOf(t: Theme): Theme {
  let v = LIQUID.get(t);
  if (v) return v;
  const c = (r: ColorRole, i = 0) => color(t, r, i);
  const fill = c('button'), ink = c('onButton');
  v = {
    ...t,
    glass: { fill: 0.5, photo: 0.78, raised: c('page'), chip: mix(c('page'), c('ink'), 0.07), tint: hexOk(c('card')) ? c('card') : '#FFFFFF', own: true },
    // the screen's one main action in the look's own button (The Baldwin: copper with espresso type, 6.6:1)
    ...(hexOk(fill) && hexOk(ink) && ratio(fill, ink) >= 4.5 ? { primary: { fill, ink, pressed: mix(fill, '#000000', 0.14) } } : {}),
  };
  LIQUID.set(t, v);
  return v;
}
const DARKS = new WeakMap<Theme, Theme>();
/** A look's dark paint, from its light one: the page is its dark panel (The Baldwin: espresso #1E1C1A), surfaces are steps
 *  of the panel's light type over it, type is the panel's light type, accents are the ones the look already uses on dark.
 *  Every text role is checked (4.5:1 on its surface; pushed toward the light type until it is). */
export function darkOf(t: Theme): Theme {
  let v = DARKS.get(t);
  if (v) return v;
  const c = (r: ColorRole, i = 0) => color(t, r, i);
  const steps = (r: ColorRole) => { const x = t.colors[r]; return Array.isArray(x) ? x.length : 1; };
  const on = hexOk(c('onInverse')) && L(c('onInverse')) > 0.6 ? c('onInverse') : '#F5F1EC';
  let page = hexOk(c('inverse')) ? c('inverse') : '#161414';
  while (L(page) > 0.03) page = mix(page, '#000000', 0.15); // a dark page, whatever the panel
  const up_ = (k: number) => mix(page, on, k);
  const card = up_(0.07);
  const muted = (k: number) => reach(mix(on, page, k), card, on, 4.5);
  const accOnDark = reach(c('accentOnDark'), card, on, 4.5);
  const arr = (r: ColorRole, f: (i: number) => string) => { const n = steps(r); return n === 1 ? f(0) : Array.from({ length: n }, (_, i) => f(i)); };
  const btn = hexOk(c('buttonOnDark')) ? c('buttonOnDark') : c('accent'), onBtn = c('onButtonOnDark');
  v = {
    ...t,
    dark: true,
    lit: t,
    coded: 'roles', // the coded screens read the dark roles (legacyTokens), whatever the light look's way
    colors: {
      ...t.colors,
      page, card,
      wash: arr('wash', (i) => up_([0.035, 0.1, 0.05, 0.045][i] ?? 0.05)),
      line: arr('line', (i) => up_([0.13, 0.17, 0.22, 0.34][i] ?? 0.2)),
      ink: on,
      inkMuted: arr('inkMuted', (i) => muted([0.3, 0.32, 0.18, 0.42, 0.46][i] ?? 0.3)),
      accentText: arr('accentText', () => accOnDark),
      inverse: up_(0.1), inverseRaised: [up_(0.15), up_(0.22)], inverseChip: up_(0.155), // (a chip a step under its raised panel: Testa Barra's spec chips 4.5:1) inverseLine: [up_(0.18), up_(0.26)],
      accentOnLight: arr('accentOnLight', (i) => c('accentOnDark', i)), onAccentOnLight: arr('onAccentOnLight', (i) => c('onAccent', i)),
      edgeStrong: [accOnDark, on], edgeMuted: muted(0.32), edgeSoft: up_(0.36), outlineOnDark: up_(0.45),
      button: btn, onButton: onBtn, buttonOnDark: btn, onButtonOnDark: onBtn,
      dataUsed: muted(0.3), dataWasted: reach(c('dataWasted'), card, on, 3),
      focus: reach(c('accentOnDark'), page, on, 3), focusBand: page,
      placeholder: up_(0.09),
    },
    ...(t.glass ? { glass: { ...t.glass, fill: 0.08, photo: 0.16, raised: up_(0.06), chip: up_(0.12), tint: '#FFFFFF' } } : {}),
    ...(t.primary ? { primary: { fill: btn, ink: onBtn, pressed: mix(btn, '#000000', 0.14) } } : {}),
  };
  DARKS.set(t, v);
  return v;
}
/** Dec 4 (Tommy: "can you fix header h1 h2 h3 etc sizing"): each custom look's one heading scale. From Mise's sizes
 *  (60 / 30 / 24 / 19 desktop, 36 / 22 / 20 / 17 phone), with the page title brought down where the face is all capitals
 *  and heavy (capitals read bigger), so it sits at about the weight of Mise's title, and up where it's condensed. */
export const HEADS: Partial<Record<BuiltIn, Heads>> = {
  baldwin: { pt: [48, 32], ct: [26, 22], sh: [22, 19], ch: [18, 16], sx: [30, 23], s: [24, 21], em: 0.72, weight: '800' }, // Archivo ExtraBold capitals
  // (their accent line is Gilda Display, a serif, not a script: a kicker a little smaller than the heading under it)
  testabarra: { pt: [58, 38], ct: [32, 26], sh: [28, 23], ch: [23, 20], sx: [26, 21], s: [19, 17], em: 0.42, weight: '400' }, // Bebas Neue: condensed
  jbaldwins: { pt: [42, 29], ct: [24, 21], sh: [21, 18], ch: [17, 15], sx: [24, 20], s: [15, 14], em: 0.8, weight: '700' }, // Cinzel Bold: wide Roman capitals
};
const WEIGHT: Record<string, string> = { Regular: '400', Medium: '500', SemiBold: '600', Bold: '700', ExtraBold: '800', Black: '900' };
/** A website-made look's scale, from its heading face: capitals or title case, condensed or not (HEADING_SCALE). */
export function headsOf(t: Theme): Heads {
  const pt = t.type.pageTitle, k = Math.min(1.3, Math.max(0.8, pt.scale ?? 1)), r = (x: number) => Math.round(x * k);
  const up_ = pt.case === 'upper';
  const P: [number, number] = up_ ? [r(46), r(32)] : [r(52), r(36)], CH: [number, number] = [r(18), r(16)];
  // a script accent (thin, small x-height) reads small, so it's set bigger than the heading under it; a serif or sans accent
  // line is a kicker a little smaller than its heading
  const script = /cursive/.test(FONT_CSS[t.type.accent.ff] || '');
  return {
    pt: P, ct: [r(26), r(22)], sh: [r(22), r(19)], ch: CH,
    sx: script ? [28, 22] : [Math.round(P[0] * 0.5), Math.round(P[1] * 0.6)], s: script ? [23, 20] : [Math.max(14, CH[0] - 3), Math.max(14, CH[1] - 2)],
    em: (up_ ? 0.7 : 0.55) / k, weight: WEIGHT[pt.fs || 'Bold'] || '700',
  };
}
const HEADED = new WeakMap<Theme, Theme>();
/** A custom look on its heading scale (the hand-built THEMES entries stay as drawn). */
export function headed(b: Brand, t: Theme): Theme {
  let v = HEADED.get(t);
  if (v) return v;
  const H = (isBuiltIn(b) && HEADS[b as BuiltIn]) || headsOf(t);
  const T = t.type;
  v = { ...t, heads: H, type: { ...T,
    pageTitle: { ...T.pageTitle, z: H.pt[0], lh: '100%', em: H.em },
    cardTitle: { ...T.cardTitle, z: H.ct[0], lh: '105%' },
    sectionHeading: { ...T.sectionHeading, z: H.sh[0], lh: '110%' },
    cardHeading: { ...T.cardHeading, z: H.ch[0], lh: '115%' },
  } };
  HEADED.set(t, v);
  return v;
}
/** The paint a look is drawn in right now: its own, under liquid glass if the company has it on, dark if the device asks. */
function variant(b: Brand, base0: Theme): Theme {
  if (b === 'mise') return base0;
  const base = headed(b, base0);
  const lit = glassOn ? liquidOf(base) : base;
  return lookMode(b) === 'dark' ? darkOf(lit) : lit;
}
/** A look's light paint of a drawn page, in its dark paint (Dec 4; Mise has its own table, `darken`). Each colour the light
 *  paint gives a role becomes that role's dark colour; type takes whichever of its light and dark colour reads better on
 *  what it really ends up on (4.5:1, else the dark paint's ink). Photos and photo moments stay exactly as they are. */
export function darkenLook(node: FNode, lit: Theme, dk: Theme): FNode {
  const FILL = new Map<string, string>(), TEXT = new Map<string, string>(), STROKE = new Map<string, string>();
  const roles = Object.keys(lit.colors) as ColorRole[];
  const put = (m: Map<string, string>, rs: ColorRole[]) => { for (const r of rs) { const v = lit.colors[r]; const n = Array.isArray(v) ? v.length : 1; for (let i = 0; i < n; i++) { const a = up(color(lit, r, i)), b = color(dk, r, i); if (hexOk(a) && !m.has(a)) m.set(a, b); } } };
  put(FILL, ['page', 'card', 'wash', 'line', 'placeholder', 'inverse', 'inverseRaised', 'inverseChip', 'inverseLine', 'accentOnLight', 'button']);
  put(TEXT, ['ink', 'inkMuted', 'accentText']);
  put(STROKE, ['line', 'edgeStrong', 'edgeMuted', 'edgeSoft', 'inverseLine', 'accentOnLight']);
  void roles;
  const darkInk = rgbOf(color(dk, 'ink')), litInk = rgbOf(color(lit, 'ink'));
  const G = dk.glass, tint = up(lit.glass?.tint || '');
  const heroFills = new Set([color(lit, 'inverse'), color(lit, 'inverseRaised'), color(lit, 'inverseRaised', 1)].map(up));
  const walkD = (n: FNode, under: [number, number, number]): FNode => {
    const fills = n.f || [];
    if (n.t !== 'T' && (fills.some((f) => f.img) || (fills.some((f) => f.c && heroFills.has(up(f.c)) && (f.o ?? 1) === 1) && /^(Hero|Stats|Liquid)/.test(n.n || '')))) return n;
    if (n.t === 'T') {
      const out = { ...n };
      const pick = (hex: string) => {
        const H = up(hex); const alt = TEXT.get(H);
        let best = [H, ...(alt ? [alt] : [])].reduce((a, b) => (contrastRgb(rgbOf(b), under) > contrastRgb(rgbOf(a), under) ? b : a));
        if (contrastRgb(rgbOf(best), under) < 4.5) best = contrastRgb(darkInk, under) >= contrastRgb(litInk, under) ? color(dk, 'ink') : color(lit, 'ink');
        return best;
      };
      if (out.f) out.f = out.f.map((f) => (f.c && hexOk(f.c) ? { ...f, c: pick(f.c) } : f));
      if (out.segs) out.segs = out.segs.map((sg) => (sg[3] && hexOk(sg[3]) ? [sg[0], sg[1], sg[2], pick(sg[3])] as typeof sg : sg));
      return out;
    }
    const out: FNode = { ...n };
    let here = under;
    if (out.f) out.f = out.f.map((f) => {
      if (!f.c || !hexOk(f.c)) return f;
      const H = up(f.c);
      let c = FILL.get(H) ?? H; let o = f.o;
      if (G && tint && H === tint && o !== undefined && o < 1 && n.gl && n.gl <= 3) { c = '#FFFFFF'; o = G.fill; } // the glass: white at 8 %
      else if (n.gl === 5 && dk.primary) c = dk.primary.fill;
      else if (!FILL.has(H) && (o ?? 1) === 1 && L(H) > 0.6 && ((n.w || 0) * (n.h || 0) > 40000 || (n.w || 0) >= 300)) c = color(dk, 'wash', 1); // a pale panel a drawing left in its own colour
      const a = o ?? 1; const rgb = rgbOf(c);
      here = [0, 1, 2].map((i) => rgb[i] * a + here[i] * (1 - a)) as [number, number, number];
      return { ...f, c, ...(o !== undefined ? { o } : {}) };
    });
    if (out.st && hexOk(out.st)) { const H = up(out.st); out.st = STROKE.get(H) ?? (L(H) > 0.5 && H !== '#FFFFFF' ? color(dk, 'line', 1) : H); }
    if (out.c) out.c = out.c.map((c) => walkD(c, here));
    if (out.meta && (out.meta as { on?: FNode }).on) { const m = { ...(out.meta as { on?: FNode; off?: FNode }) }; if (m.on) m.on = walkD(m.on, under); if (m.off) m.off = walkD(m.off, under); out.meta = m as FNode['meta']; }
    return out;
  };
  return walkD(node, rgbOf(color(dk, 'page')));
}

/* ── Looks as data (Nov 22, "Your Look from your website"; Figma 09 · Idea Board → 44) ─────────────────────────────────
 * A look made from a website is a LookSpec (src/lib/lookspec.ts): a dozen colours, three faces, its logo files, its icon
 * and its photo. `themeFromSpec` fills every role of a Theme from it, the same way Testa Barra's and J.Baldwin's looks were
 * filled by hand on Nov 17 (their paint is the reference). The spec arrives with the session, the join screen, an
 * account's link or a certificate; anything else asks the server once (`ensureLook`). */
/** Every face a data look uses, loaded from Google Fonts on demand (the CSP allows fonts.googleapis.com). */
const GENERIC: Record<string, string> = { serif: 'Georgia, serif', sans: "system-ui, sans-serif", script: 'cursive', mono: 'ui-monospace, monospace' };
function registerFont(name: string) {
  if (FONTS[name]) return;
  const kind = /script|hand|vibes|pinyon|dancing|pacifico/i.test(name) ? 'script' : /mono/i.test(name) ? 'mono' : /serif|cinzel|playfair|garamond|baskerville|caslon|bodoni|lora|gilda|prata|cormorant|marcellus|italiana|merriweather|abril/i.test(name) && !/sans/i.test(name) ? 'serif' : 'sans';
  FONTS[name] = { css: `'${name}', ${GENERIC[kind]}`, google: name.replace(/ /g, '+'), data: true };
  FONT_CSS[name] = FONTS[name].css;
}
/** A data look's paint, from its spec. */
export function themeFromSpec(id: Brand, spec: LookSpec): Theme {
  const c = spec.colors, f = spec.fonts;
  for (const face of [f.heading, f.accent, f.body]) registerFont(face);
  const upper = f.headingCase === 'upper';
  const scale = HEADING_SCALE[f.heading] ?? 1;
  const head: TypeSpec = { ff: f.heading, fs: 'Bold', ...(scale !== 1 ? { scale } : {}), ...(upper ? { ls: '2%' } : {}), case: upper ? 'upper' : 'title' };
  const onDarkMuted = (t: number) => mix(c.onPanel, c.panel, t);
  const danger = bestOn('#FFFFFF', [c.accentLight], 4.5) === c.accentLight && /^#[89A-F]/.test(c.accentLight) && ratio(c.accentLight, '#FFFFFF') >= 4.5 ? c.accentLight : '#8E2F24';
  const logo = spec.logo.dark || spec.logo.light;
  const plate = !spec.logo.dark && spec.logo.light ? c.card : undefined; // a logo with no version for dark sits on a light plate
  const W = 164, maxH = 64;
  const box = logo ? (() => { const [, , w, h] = logo.crop; const k = Math.min(W / w, maxH / h); return { w: Math.round(w * k * 10) / 10, h: Math.round(h * k * 10) / 10 }; })() : null;
  return {
    brand: id,
    colors: {
      page: c.page, card: c.card, wash: [mix(c.card, c.page, 0.5), mix(c.page, c.ink, 0.04), c.page, mix(c.page, c.muted, 0.05)],
      line: [mix(c.page, c.ink, 0.07), mix(c.page, c.ink, 0.11), mix(c.page, c.ink, 0.18), c.line],
      ink: c.ink, inkMuted: [c.muted, c.muted, mix(c.ink, c.muted, 0.5), c.muted, mix(c.muted, c.page, 0.35)], accentText: [c.accentLight, c.accentLight],
      inverse: c.panel, inverseRaised: [mix(c.panel, c.onPanel, 0.06), mix(c.panel, c.onPanel, 0.14)], inverseChip: mix(c.panel, c.onPanel, 0.16), inverseLine: [mix(c.panel, c.onPanel, 0.1), mix(c.panel, c.onPanel, 0.18)],
      onInverse: [c.onPanel, mix(c.onPanel, c.panel, 0.04), c.ink], onInverseMuted: [onDarkMuted(0.1), onDarkMuted(0.15), onDarkMuted(0.22)], onInverseLabel: c.label, accentOnDark: [c.accentDark, c.accentDark],
      accent: [c.accentDark, c.accentDark], onAccent: [c.onAccentDark, c.onAccentDark, c.onAccentDark], danger, onDanger: '#FFFFFF',
      accentOnLight: [c.accentLight, c.accentLight], onAccentOnLight: [c.onAccentLight, c.onAccentLight, c.onAccentLight], placeholder: mix(c.page, c.muted, 0.12),
      edgeStrong: [c.accentLight, c.ink], edgeMuted: c.muted, edgeSoft: mix(c.muted, c.page, 0.3), outlineOnDark: mix(c.panel, c.onPanel, 0.45),
      button: c.panel, onButton: c.onPanel, buttonOnDark: c.accentDark, onButtonOnDark: c.onAccentDark,
      new: '#E7E2F0', onNew: '#4B3F6B', tape: c.accentDark, onTape: c.onAccentDark,
      dataUsed: c.panel, dataWasted: c.accentLight, focus: c.accentLight, focusBand: c.card,
    },
    type: {
      pageTitle: head, cardTitle: head, sectionHeading: head, cardHeading: head, smallHeading: head,
      label: { ff: f.body, ls: '12%', case: 'as-is' }, body: { ff: f.body, case: 'as-is' },
      accent: { ff: f.accent, fs: 'Regular', lh: '115%', case: 'as-is' },
    },
    accentLine: 'script',
    logo: null,
    ...(logo && box ? {
      drawnLogo: { src: logo.src, alt: spec.name, w: box.w, h: box.h, crop: logo.crop, ...(plate ? { plate } : {}) },
      mark: { src: logo.src, alt: spec.name, barH: Math.min(32, Math.round(28 * Math.min(1.15, (box.w / box.h) / 2.8 + 0.6))), crop: logo.crop, ...(plate ? { plate } : {}) },
    } : { mark: { src: MISE_ON_DARK, alt: spec.name, barH: 28, crop: MISE_CROP } }),
    ...(spec.icon ? { iconSrc: spec.icon } : {}),
    ...(spec.photo ? { photo: spec.photo } : {}),
    demoPill: { tint: c.accentDark, tintO: 0.24, ink: mix(c.accentDark, '#FFFFFF', 0.55), muted: c.label },
    coded: 'roles',
    activeNav: 'drawn',
    photoTextLight: false,
    quietVideoCaptions: false,
  };
}
/** A data look's spec arrived: its paint is ready to draw. `quiet`: don't announce (the caller applies). */
export function registerLook(id: string, spec: unknown, { quiet = false } = {}): boolean {
  if (!isDataBrand(id) || !validSpec(spec)) return false;
  const same = JSON.stringify(DATA_SPECS.get(id)) === JSON.stringify(spec);
  DATA_SPECS.set(id, spec);
  if (!same || !DATA_THEMES.has(id)) DATA_THEMES.set(id, themeFromSpec(id, spec));
  if (!quiet && !same) apply();
  return true;
}
const asking = new Map<string, Promise<void>>();
/** Ask the server for a data look's paint once (a worn look's is public; a draft only for its own company). */
export function ensureLook(id: Brand): Promise<void> {
  if (!isDataBrand(id) || DATA_THEMES.has(id) || !inBrowser) return Promise.resolve();
  if (!asking.has(id)) asking.set(id, fetch(`/api/looks/${id}/spec`, { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null))
    .then((d) => { if (d?.spec) registerLook(id, d.spec); }).catch(() => {}));
  return asking.get(id)!;
}
/** The paint for a look id: a hand-built look, a registered data look, else Mise (a data look not yet here asks for it). */
export function lookTheme(b: Brand): Theme {
  if (b === 'mise' && miseDark) return MISE_DARK; // Dec 2: the person's own choice on this device (the theme toggle)
  if (isBuiltIn(b)) return variant(b, THEMES[b]); // Dec 4: under its glass, light or dark (THEMES.mise as it is)
  let t = DATA_THEMES.get(b);
  if (!t && DATA_SPECS.has(b)) { t = themeFromSpec(b, DATA_SPECS.get(b)!); DATA_THEMES.set(b, t); }
  if (t) return variant(b, t);
  void ensureLook(b);
  return THEMES.mise;
}
/** Your Look's live preview (the iframe at ?look-preview=<id>): the draft's paint, and every change the Adjust screen
 *  posts to it (same origin only). */
if (inBrowser) {
  try {
    const pv = new URLSearchParams(location.search).get('look-preview');
    if (isDataBrand(pv)) { fromPreview = pv; void ensureLook(pv); }
    else if (isBuiltIn(pv)) fromPreview = pv; // the Before side of Your Look's before/after
    window.addEventListener('message', (e) => {
      if (e.origin !== location.origin || e.data?.type !== 'mise-look-preview' || !isDataBrand(e.data.id) || e.data.id !== fromPreview) return;
      registerLook(e.data.id, e.data.spec);
    });
  } catch { /* not in a browser */ }
}

export function theme(b: Brand = currentBrand()): Theme { return lookTheme(b); }
/** A role's colour in a brand (tone step `i`, or the last step the brand has). */
export function color(t: Theme, role: ColorRole, i = 0): string {
  const v = t.colors[role];
  return Array.isArray(v) ? v[Math.min(i, v.length - 1)] : v;
}

/* The roles as CSS variables on <html>, so coded screens and the shared CSS (the hero's fade) paint from the same object. */
const cssName = (r: string) => '--c-' + r.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
/** Every face a look uses: its CSS stack, and where it loads from. The Baldwin's and Mise's load with the app (index.html);
 *  a newer look's faces load when that look is first drawn (`loadFonts`), so nobody else downloads them.
 *  ACCENT_FACE (Nov 17): Testa Barra's and J.Baldwin's accent line is Gilda Display, a free stand-in for the licensed TAN
 *  Grandeur both sites use (Tommy: Bigelow Rules was "too cartoony"). Swapping in the real face is one place: point
 *  ACCENT_FACE at a new entry here (its stack, and a Google Fonts family or a self-hosted @font-face in styles.css). */
export const FONTS: Record<string, { css: string; google?: string; data?: boolean }> = {
  // Dec 18: DM Mono (Mise's labels before Espresso Glass) loads only when a look uses it; DM Serif Display stays preloaded
  // for Your Look's face picker in Custom Brand admins (test/mise-rebrand.test.mjs)
  Archivo: { css: "'Archivo', system-ui, sans-serif" }, 'DM Serif Display': { css: "'DM Serif Display', Georgia, serif" },
  'DM Mono': { css: "'DM Mono', ui-monospace, monospace", google: 'DM+Mono:wght@400;500' }, 'Pinyon Script': { css: "'Pinyon Script', cursive" }, 'Reenie Beanie': { css: "'Reenie Beanie', cursive" },
  'Bebas Neue': { css: "'Bebas Neue', 'Archivo Narrow', sans-serif", google: 'Bebas+Neue' },
  Cinzel: { css: "'Cinzel', Georgia, serif", google: 'Cinzel:wght@400;600;700' },
  Montserrat: { css: "'Montserrat', system-ui, sans-serif", google: 'Montserrat:ital,wght@0,400;0,500;0,600;0,700;0,800;1,400' },
  'Gilda Display': { css: "'Gilda Display', Georgia, serif", google: 'Gilda+Display' },
  // Dec 2 (Espresso Glass, Mise): loaded with the app (index.html), like Mise's faces before them
  Geist: { css: "'Geist', system-ui, sans-serif" }, 'Geist Mono': { css: "'Geist Mono', ui-monospace, monospace" },
  'Instrument Serif': { css: "'Instrument Serif', Georgia, serif" },
};
const FONT_CSS: Record<string, string> = Object.fromEntries(Object.entries(FONTS).map(([k, v]) => [k, v.css]));
/** The CSS stack for a face (FigmaNode uses it for drawn text). */
export const fontCss = (ff: string | undefined) => (ff && FONT_CSS[ff]) || FONT_CSS.Archivo;
/** A look's faces that load on demand: one Google Fonts stylesheet (inside the CSP's style-src). */
export function fontsUrl(t: Theme): string | null {
  const fams = [...new Set(Object.values(t.type).filter((x) => !FONTS[x.ff]?.data).map((x) => FONTS[x.ff]?.google).filter(Boolean))];
  return fams.length ? `https://fonts.googleapis.com/css2?${fams.map((f) => 'family=' + f).join('&')}&display=swap` : null;
}
function loadFonts(t: Theme) {
  const href = fontsUrl(t);
  if (href && !document.querySelector(`link[data-look-fonts="${t.brand}"]`)) {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; l.dataset.lookFonts = t.brand;
    document.head.appendChild(l);
  }
  // Nov 22: a data look's faces, one family each (a family that lacks a weight would fail a combined request): the regular
  // face, then the weights the app uses (ignored by Google when the family doesn't have them)
  for (const ff of new Set(Object.values(t.type).map((x) => x.ff))) {
    const F = FONTS[ff];
    if (!F?.data || document.querySelector(`link[data-look-face="${ff}"]`)) continue;
    for (const q of ['', ':wght@400;500;600;700']) {
      const l = document.createElement('link'); l.rel = 'stylesheet'; l.dataset.lookFace = ff;
      l.href = `https://fonts.googleapis.com/css2?family=${F.google}${q}&display=swap`;
      document.head.appendChild(l);
    }
  }
}
/** Re-render when the look changes (a data look's paint arrived, the preview changed): `useLookVersion()` in a component. */
export function onLookChange(fn: () => void) { if (!inBrowser) return () => {}; window.addEventListener('brandchange', fn); return () => window.removeEventListener('brandchange', fn); }
/** The admin's select chevron (Nov 17, Tommy: "fix the drop-down arrows in the pill"), drawn in one of the look's colours. */
export const chevron = (hex: string) => `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3E%3Cpath d='M1 1.5l5 5 5-5' fill='none' stroke='%23${hex.replace('#', '')}' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")`;
export function themeVars(t: Theme): Record<string, string> {
  const out: Record<string, string> = {};
  for (const r of Object.keys(t.colors) as ColorRole[]) out[cssName(r)] = color(t, r);
  // every <select> in the admin: ink on light surfaces, the on-dark type colour in the dark sidebar (src/styles.css)
  out['--select-chevron'] = chevron(color(t, 'ink'));
  out['--select-chevron-on-dark'] = chevron(color(t, 'onInverse'));
  for (const r of Object.keys(t.type) as TypeRole[]) out['--font-' + r.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())] = FONT_CSS[t.type[r].ff] || FONT_CSS.Archivo;
  if (t.coded === 'roles') Object.assign(out, legacyTokens(t));
  // Nov 21 (Mise A2): the primary button, the active nav item, progress and the unread count (styles.css .brand-mise)
  if (t.primary) Object.assign(out, { '--c-primary': t.primary.fill, '--c-on-primary': t.primary.ink, '--c-primary-pressed': t.primary.pressed });
  if (t.navActive) Object.assign(out, { '--nav-active-tint': `rgb(${hexRgb(t.navActive.tint)} / ${t.navActive.tintO})`, '--nav-active-bar': t.navActive.bar });
  if (t.progress) Object.assign(out, { '--c-progress': t.progress.onLight, '--c-progress-on-dark': t.progress.onDark });
  if (t.control) out['--c-control'] = t.control;
  if (t.sidebarCounts) Object.assign(out, { '--c-count-chip': t.sidebarCounts.chip, '--c-unread': t.sidebarCounts.unread, '--c-on-unread': t.sidebarCounts.onUnread });
  // Dec 2 (Espresso Glass): the moment title's and the numbers' faces, and the glass (styles.css .brand-mise)
  if (t.moment) out['--font-moment'] = FONT_CSS[t.moment.ff];
  if (t.numbers) out['--font-numbers'] = FONT_CSS[t.numbers.ff];
  if (t.glass && !t.glass.own) Object.assign(out, { '--glass-fill': `rgb(255 255 255 / ${t.glass.fill})`, '--glass-photo': `rgb(255 255 255 / ${t.glass.photo})` });
  // Dec 4: a custom look's heading scale (styles.css html:not(.brand-mise) headings)
  if (t.heads) {
    const H = t.heads, px = (n: number) => n + 'px';
    Object.assign(out, { '--h-pt': px(H.pt[0]), '--hp-pt': px(H.pt[1]), '--h-ct': px(H.ct[0]), '--hp-ct': px(H.ct[1]), '--h-sh': px(H.sh[0]), '--hp-sh': px(H.sh[1]),
      '--h-ch': px(H.ch[0]), '--hp-ch': px(H.ch[1]), '--h-sx': px(H.sx[0]), '--hp-sx': px(H.sx[1]), '--h-s': px(H.s[0]), '--hp-s': px(H.s[1]), '--h-weight': H.weight,
      '--h-ff': FONT_CSS[t.type.pageTitle.ff] || FONT_CSS.Archivo, '--h-ls': t.type.pageTitle.ls ? `${parseFloat(t.type.pageTitle.ls) / 100}em` : '0' });
  }
  // Dec 4: a look under its own glass (styles.css .look-glass): its tint, the page light from its accents, its panel
  if (t.glass?.own) {
    const a = color(t.lit || t, 'accentOnLight'), b0 = color(t.lit || t, 'accent'), panel = color(t.lit || t, 'inverse');
    const b = hexOk(a) && hexOk(b0) && ratio(a, b0) > 1.6 ? b0 : panel;
    Object.assign(out, {
      '--lg-tint': hexRgb(t.glass.tint || '#FFFFFF'), '--lg-fill': String(t.glass.fill), '--lg-cap': t.dark ? '0.1' : '0.74',
      '--lg-glow-a': hexRgb(hexOk(a) ? a : '#888888'), '--lg-glow-b': hexRgb(hexOk(b) ? b : '#888888'),
      '--lg-page': hexRgb(color(t, 'page')), '--lg-panel': hexRgb(color(t.lit || t, 'inverse')), '--lg-on-panel': color(t.lit || t, 'onInverse'), '--lg-ink': hexRgb(color(t, 'ink')),
    });
  }
  return out;
}
const hexRgb = (hex: string) => { const n = parseInt(hex.slice(1, 7), 16); return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`; };
/** The palette tokens the coded screens read (styles.css :root, written in The Baldwin's paint), filled from a look's
 *  roles (Nov 17). Only for `coded: 'roles'` looks: The Baldwin keeps :root and Mise its .brand-mise block, unchanged. */
export function legacyTokens(t: Theme): Record<string, string> {
  const c = (r: ColorRole, i = 0) => color(t, r, i);
  const head = t.type.sectionHeading;
  const W: Record<string, string> = { Regular: '400', Medium: '500', SemiBold: '600', Bold: '700', ExtraBold: '800' };
  return {
    '--ink': c('ink'), '--ink-fill': c('inverse'), '--cream': c('page'), '--card': c('card'), '--line': c('line'),
    '--copper': c('accentOnLight'), '--copper-dk': c('accentText'), '--copper-rgb': hexRgb(c('accentOnLight')),
    '--copper-text': c('accentOnDark'), '--on-copper': c('onAccentOnLight'), '--muted': c('inkMuted'),
    '--copper-lt': c('wash', 1), '--copper-lt-2': c('line', 0),
    '--tint': c('wash', 1), '--tint-2': c('wash', 2), '--tint-3': c('line', 0),
    '--border': c('line', 1), '--border-2': c('line', 2), '--hair': c('line', 0),
    '--wash': c('wash', 0), '--wash-2': c('wash', 2), '--wash-3': c('wash', 3), '--wash-4': c('card'),
    '--dark-2': c('inverseRaised', 0), '--dark-3': c('inverseChip'), '--dark-line': c('inverseLine', 0),
    '--on-dark-muted': c('onInverseLabel'), '--on-dark-2': c('onInverseMuted', 1), '--on-dark-3': c('onInverseMuted', 0), '--ink-2': c('ink'),
    '--look-head-weight': W[head.fs || 'Bold'] || '700', '--look-head-ls': head.ls ? `${parseFloat(head.ls) / 100}em` : '0',
    '--look-body': FONT_CSS[t.type.body.ff] || FONT_CSS.Archivo, // the coded screens' text face (styles.css falls back to Archivo)
    // Dec 4 (a look's dark): the tints chips and initials sit on keep a touch of the accent, so they read apart from the card
    ...(t.dark ? { '--copper-lt': mix(c('card'), c('accentOnDark'), 0.3), '--copper-lt-2': mix(c('card'), c('accentOnDark'), 0.22), '--tint': mix(c('card'), c('accentOnDark'), 0.16) } : {}),
  };
}
const LEGACY_KEYS = Object.keys(legacyTokens(THEMES.testabarra));
const A2_KEYS = Object.keys(themeVars(THEMES.mise)).filter((k) => !(k in themeVars(THEMES.baldwin)));
const LG_KEYS = ['--h-pt', '--hp-pt', '--h-ct', '--hp-ct', '--h-sh', '--hp-sh', '--h-ch', '--hp-ch', '--h-sx', '--hp-sx', '--h-s', '--hp-s', '--h-weight', '--h-ff', '--h-ls', '--lg-page', '--lg-tint', '--lg-fill', '--lg-cap', '--lg-glow-a', '--lg-glow-b', '--lg-panel', '--lg-on-panel', '--lg-ink', '--c-primary', '--c-on-primary', '--c-primary-pressed'];
const PAINT_KEY = 'look-paint'; // Dec 4: the last look's page and ink, so public/theme-init.js paints a dark look before the app runs
/** What a phone paints its status bar (Dec 6): the page under a floating glass bar, the dark panel above a flat look's bar. */
export const barColor = (t: Theme) => color(t, t.glass ? 'page' : 'inverse');
// The look changed: the class on <html>, the role variables, and a 'brandchange' event (favicon.ts swaps the tab icon on it).
function apply() {
  if (!inBrowser) return;
  const b = currentBrand(); const root = document.documentElement; const t = lookTheme(b);
  root.classList.toggle('brand-mise', b === 'mise');
  root.classList.toggle('mise-dark', b === 'mise' && miseDark); // Dec 2: Mise's dark mode (styles.css .brand-mise.mise-dark)
  root.classList.toggle('look-roles', t.coded === 'roles'); // Nov 17: the coded screens painted from the look's roles
  root.classList.toggle('look-glass', b !== 'mise' && !!t.glass?.own); // Dec 4: a look under its own liquid glass (styles.css)
  root.classList.toggle('look-dark', b !== 'mise' && !!t.dark); // Dec 4: a look's dark (styles.css .look-dark)
  root.dataset.brand = b;
  if (t.coded !== 'roles') for (const k of LEGACY_KEYS) root.style.removeProperty(k); // back to :root (The Baldwin) or .brand-mise
  for (const k of A2_KEYS) root.style.removeProperty(k); // (a look without them never keeps Mise's)
  for (const k of LG_KEYS) root.style.removeProperty(k);
  root.style.removeProperty('background-color'); root.style.removeProperty('color'); // public/theme-init.js's first paint: the CSS takes over
  try { if (b === 'mise') localStorage.removeItem(PAINT_KEY); else localStorage.setItem(PAINT_KEY, JSON.stringify({ b, dark: !!t.dark, page: color(t, 'page'), ink: color(t, 'ink'), bar: barColor(t) })); } catch { /* private mode */ }
  for (const [k, v] of Object.entries(themeVars(t))) root.style.setProperty(k, v);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', barColor(t));
  loadFonts(t);
  window.dispatchEvent(new Event('brandchange'));
}
apply();

/* ── 3. What each drawn colour is (the same for every brand) ───────────────────────────────────────────────────────────
 * The pages were drawn in The Baldwin's paint. Each entry: drawn colour → `role` or `role.step`. Text depends on what it
 * sits on. A colour that isn't listed keeps its drawn value in every brand (greens for "done", photo shades, white). */
type Ref = `${ColorRole}` | `${ColorRole}.${number}`;
export const DRAWN: Record<'fill' | 'stroke' | 'textOnLight' | 'textOnDark' | 'textOnAccent', Record<string, Ref>> = {
  fill: {
    '#F2EEE7': 'page', '#FBF9F5': 'card', '#F3EEE6': 'wash.0', '#EFE3D3': 'wash.1', '#F1EADF': 'wash.2', '#EEF0E6': 'wash.3',
    '#E4DCCF': 'line.0', '#DDD3C5': 'line.1', '#CFC5B6': 'line.2',
    '#1E1C1A': 'inverse', '#2A2724': 'inverseRaised.0', '#3F3A35': 'inverseRaised.1', '#3A3632': 'inverseLine.0',
    '#C49A6C': 'accent.0', '#8A5A3A': 'accent.1', '#8E2F24': 'danger', '#E7DECF': 'placeholder',
  },
  stroke: {
    '#E4DCCF': 'line.0', '#DDD3C5': 'line.1', '#B8AFA3': 'line.3', '#8A5A3A': 'edgeStrong.0', '#1E1C1A': 'edgeStrong.1',
    '#C49A6C': 'accent.0', '#6B645B': 'edgeMuted', '#A39B90': 'edgeSoft', '#3A3632': 'inverseLine.0', '#4A443D': 'inverseLine.1',
    '#8A8178': 'outlineOnDark',
  },
  textOnLight: {
    '#1E1C1A': 'ink', '#5E574F': 'inkMuted.0', '#6B645B': 'inkMuted.1', '#4A443D': 'inkMuted.2', '#A39B90': 'inkMuted.3', '#B8AFA3': 'inkMuted.4',
    '#8A5A3A': 'accentText.0', '#C49A6C': 'accentText.1',
  },
  textOnDark: {
    // step 2: dark type that a drawing left on a dark fill (the beer page's tap-colour chips); a brand may repair it
    '#F2EEE7': 'onInverse.0', '#EDE6DC': 'onInverse.1', '#1E1C1A': 'onInverse.2', '#E2DACF': 'onInverseMuted.0', '#D9D1C6': 'onInverseMuted.1', '#CFC6BA': 'onInverseMuted.2',
    '#B8AFA3': 'onInverseLabel', '#C49A6C': 'accentOnDark.0', '#8A5A3A': 'accentOnDark.1',
  },
  textOnAccent: { '#1E1C1A': 'onAccent.0', '#FFFFFF': 'onAccent.1', '#F2EEE7': 'onAccent.2' },
};
/** The drawn colour for a role: what shared layouts (the cinematic hero) are built in, before a brand paints them. */
export function drawn(role: ColorRole, i = 0) { return color(THEMES.baldwin, role, i); }
function paint(t: Theme, ctx: keyof typeof DRAWN, hex: string | undefined, onLight = false): string | undefined {
  const ref = hex && DRAWN[ctx][hex.toUpperCase()];
  if (!ref) return undefined;
  const [role, step] = ref.split('.') as [ColorRole, string?];
  // Nov 17: an accent fill or outline drawn on a light surface takes the look's accent for light (the same for The Baldwin)
  const r: ColorRole = onLight && role === 'accent' && ctx !== 'textOnAccent' ? 'accentOnLight' : role;
  return color(t, r, step ? Number(step) : 0);
}
const roleOf = (ctx: keyof typeof DRAWN, hex?: string) => (hex ? DRAWN[ctx][hex.toUpperCase()]?.split('.')[0] : undefined) as ColorRole | undefined;

/* ── Helpers ───────────────────────────────────────────────────────────────────────────────────────────────────────── */

function lum(hex: string) {
  const n = parseInt(hex.slice(1, 7), 16);
  const ch = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * ch((n >> 16) & 255) + 0.7152 * ch((n >> 8) & 255) + 0.0722 * ch(n & 255);
}
/** A frame whose background is a photo under a Shade layer (the program level cards): its text sits on dark. */
const ON_PHOTO = '#000001';
const isDark = (hex?: string) => !!hex && /^#[0-9a-f]{6}/i.test(hex) && lum(hex) < 0.2;
const up = (s?: string) => (s || '').toUpperCase();
const solid = (n: FNode) => n.f?.find((f) => f.c && (f.o ?? 1) > 0.5)?.c;
const find = (n: FNode, f: (x: FNode) => boolean): FNode | null => { if (f(n)) return n; for (const c of n.c || []) { const r = find(c, f); if (r) return r; } return null; };
const all = (n: FNode, f: (x: FNode) => boolean, out: FNode[] = []) => { if (f(n)) out.push(n); (n.c || []).forEach((c) => all(c, f, out)); return out; };

const SMALL = new Set(['a', 'an', 'and', 'of', 'the', 'to', 'or', 'at', 'by', 'in', 'on', 'for', 'with']);
// Nov 11: short names that stay in capitals ("USA" read "Usa" on the Wine page). Nov 14: "ID" ("Check ID" read "Check Id").
const KEEP_CAPS = new Set(['usa', 'uk', 'ipa', 'vs', 'vsop', 'xo', 'xxo', 'abv', 'pos', 'na', 'ny', 'diy', 'tv', 'am', 'pm', 'id']);
/** "OLD FASHIONED" → "Old Fashioned"; leaves mixed-case text alone. */
export function titleCase(s: string) {
  if (!s || s !== s.toUpperCase() || !/[A-Z]{2}/.test(s)) return s;
  // split on any space or line break and keep it ("SOMMELIER\nPROGRAM" → "Sommelier\nProgram")
  let i = -1;
  return s.toLowerCase().split(/(\s+)/).map((w) => { if (/^\s*$/.test(w)) return w; i++; return !/['’]/.test(w) && KEEP_CAPS.has(w.replace(/[^a-z]/g, '')) ? w.toUpperCase() : i > 0 && SMALL.has(w) ? w : w.replace(/(^|-)([^a-z]*)([a-z])/g, (_m, h, p, c) => h + p + c.toUpperCase()); }).join('');
}
/** A title in the brand's case: The Baldwin's capitals, Mise's Title Case. For coded screens ("MY PATH" / "My Path"). */
export function brandTitle(s: string, t: Theme = theme()) { return t.type.pageTitle.case === 'title' ? titleCase(s) : s.toUpperCase(); }

/* ── Type roles: which role each drawn text plays ──────────────────────────────────────────────────────────────────────
 * Drawn type (The Baldwin): Archivo ExtraBold for every heading, Archivo Bold/SemiBold small capitals for labels, Pinyon
 * Script for the accent line. Which heading is which comes from where it sits:
 *   the page's own title (one per page: the hero's title)      → pageTitle
 *   a big title inside a card (program levels, hub tiles)        → cardTitle
 *   a small bold heading (a lesson's "01" badge)                 → smallHeading
 *   a section heading ("Your Path", "Start Here"), 26 px and up  → sectionHeading; smaller ones → cardHeading */
type Ctx = { title: FNode | null; card: number | null; outline?: boolean;
  /** Dec 2 (Espresso Glass): `moment`: this page's title is the moment title; `flip`: inside a dark panel that became light
   *  glass (its drawn light type turns to ink); `keep`: inside a photo moment that stays dark; `inGlass`: inside a glass card. */
  moment?: boolean; flip?: boolean; keep?: boolean; inGlass?: boolean; link?: boolean;
  /** Dec 4: the script lines that sit with the page title (a custom look sizes them with it) */
  titleScripts?: Set<FNode> };
/** The page's own title: the biggest ExtraBold text in the hero; with no hero, the first ExtraBold text of 40 px or more. */
function pageTitle(main: FNode): FNode | null {
  const heavy = (t: FNode) => t.t === 'T' && t.ff === 'Archivo' && t.fs === 'ExtraBold';
  const hero = find(main, (n) => /^(Hero|Header)\b/.test(n.n || '') && n.t !== 'T');
  const inHero = hero ? all(hero, (t) => heavy(t) && ((t.z || 0) >= 30 || !!t.lw)) : [];
  if (inHero.length) return inHero.reduce((a, b) => ((b.z || 0) > (a.z || 0) ? b : a));
  return all(main, (t) => heavy(t) && (t.z || 0) >= 40)[0] || null;
}
function typeRole(t: FNode, bg: string | undefined, inPill: boolean, ctx: Ctx): TypeRole {
  if (t.ff === 'Pinyon Script') return 'accent';
  const z = t.z || 14;
  if (t.ff === 'Archivo' && t.fs === 'ExtraBold') {
    if (t === ctx.title) return 'pageTitle';
    if (ctx.card && (z >= 40 || (bg === ON_PHOTO && z >= 22)) && ctx.card >= 200) return 'cardTitle';
    if (z < 18) return 'smallHeading';
    return z >= 26 || (!ctx.card && t.lw) ? 'sectionHeading' : 'cardHeading';
  }
  if (t.ff === 'Archivo' && (t.fs === 'Bold' || t.fs === 'SemiBold') && z <= 12.5 && !inPill && t.s && t.s === t.s.toUpperCase() && /[A-Z]{2}/.test(t.s)) return 'label';
  return 'body';
}

const scaled = (z: number, k: number) => Math.round(z * k * 2) / 2;
function themeText(th: Theme, t: FNode, bg: string | undefined, drawnBg: string | undefined, inPill: boolean, ctx: Ctx) {
  const dark = isDark(bg) || bg === ON_PHOTO;
  const role = typeRole(t, bg, inPill, ctx);
  const spec = th.type[role];
  // Accessibility (Nov 12 scan): the page's headings become real h1–h3 (FigmaNode). The level comes from the drawn type, so
  // it's the same in every brand; `outlinePage` evens out the order afterwards.
  if (ctx.outline && !inPill && !t.to && /\p{L}/u.test(t.s || '')) { // (a number on its own, a step's "01", is a badge, not a heading)
    const want = role === 'pageTitle' ? 1 : role === 'sectionHeading' || (role === 'cardHeading' && (t.z || 14) >= 26) ? 2 : role === 'cardTitle' || role === 'cardHeading' ? 3 : 0;
    if (want) t.hd = want;
  }
  // Edit Mode: a field on a dark panel draws its outline light; a title typed in the brand's case, not forced to capitals
  if (t.ed) t.ed = { ...t.ed, ...(th.type.pageTitle.case === 'title' ? { u: undefined } : {}), ...(dark ? { dk: 1 as const } : {}) };
  // colour: what the drawn colour is, on what it sits
  const c = up(solid(t));
  // Dec 2 (Espresso Glass): type drawn for a dark panel that is now light glass: its light roles become their ink roles
  const flipped = !!ctx.flip && isDark(drawnBg) && !isDark(bg) && bg !== ON_PHOTO;
  const p = flipped ? flipText(th, c, t) : paint(th, isDark(bg) ? 'textOnDark' : 'textOnLight', c);
  if (p) t.f = [{ c: p }];
  // Dec 2 (Espresso Glass: one action colour, one progress/link colour): the drawn accent type on light is signal only
  // where it's a link; a heading drawn in the accent (the Three-Line Drop's "Side") is ink, a small capitals label muted
  if (th.glass && !th.glass.own && p && up(p) === up(color(th, 'accentText')) && !ctx.link && !t.to && !/[→←]/.test(t.s || '')) {
    const label = (t.z || 14) <= 13 && (t.s || '') === (t.s || '').toUpperCase() && /[A-Z]/.test(t.s || '');
    if (label) t.f = [{ c: color(th, 'inkMuted') }]; else if ((t.z || 14) >= 17) t.f = [{ c: color(th, 'ink') }];
  }
  if (th.photoTextLight && bg === ON_PHOTO && t.f?.[0]?.c && ![color(th, 'onInverse'), color(th, 'onInverseMuted'), '#FFFFFF'].includes(up(t.f[0].c))) t.f = [{ c: color(th, 'onInverseMuted') }];
  // on a filled accent or warning (a pill, a badge, a count): the brand's ink for that fill. Nov 17: an accent fill that sits
  // on light was painted in the look's accent for light (its deep accent), so the ink is the one for that fill
  const under = drawnBg && DRAWN.fill[up(drawnBg)];
  if (under?.startsWith('accent')) {
    const step = Number(under.split('.')[1] || 0);
    const onLightFill = up(bg) === up(color(th, 'accentOnLight', step)) && up(bg) !== up(color(th, 'accent', step));
    const ref = DRAWN.textOnAccent[up(c)];
    t.f = [{ c: onLightFill ? color(th, 'onAccentOnLight', ref ? Number(ref.split('.')[1] || 0) : 0) : paint(th, 'textOnAccent', c) || color(th, 'onAccent') }];
  } else if (under === 'danger') {
    t.f = [{ c: color(th, 'onDanger') }];
    // Dec 2 (Espresso Glass, Tommy: allergens always clearly visible): Geist SemiBold 11, capitals, a little tracking
    if (th.glass) { Object.assign(t, { ff: th.type.body.ff, fs: 'SemiBold', z: 11, ls: '8%', s: (t.s || '').toUpperCase() }); return; }
  }
  // type
  const z = t.z || 14;
  // Nov 17: a look whose body or accent line is another face (J.Baldwin's Montserrat; Gilda Display for the script line).
  // The Baldwin's and Mise's are the drawn faces, so their text is left as drawn.
  if (role === 'body') { if (spec.ff !== t.ff && t.ff === ARCHIVO) t.ff = spec.ff; numeric(th, t); return; }
  if (role === 'accent') {
    // Dec 4: a custom look's script line: one size above the page title, one above every other heading
    if (th.heads && th.accentLine === 'script') { const top = !!ctx.titleScripts?.has(t); t.z = top ? th.heads.sx[0] : th.heads.s[0]; t.sx = top ? 1 : 2; t.lh = '115%'; }
    if (spec.ff !== t.ff && th.accentLine === 'script') { t.ff = spec.ff; if (spec.fs) t.fs = spec.fs; if (spec.scale) t.z = scaled(z, spec.scale); if (spec.ls) t.ls = spec.ls; if (spec.lh) t.lh = spec.lh; }
    return;
  }
  // (the drawn text is already in The Baldwin's case, so only a Title Case brand changes it)
  if (spec.case === 'title' && role !== 'label') t.s = titleCase(t.s || '');
  if (role === 'label') { t.ff = spec.ff; if (spec.fs) t.fs = spec.fs; if (spec.ls) t.ls = spec.ls; return; }
  if (spec.z === undefined) { // the drawn size (Nov 17: times the look's scale, with its tracking)
    t.ff = spec.ff; if (spec.fs) t.fs = spec.fs;
    if (spec.scale) t.z = scaled(z, spec.scale);
    if (spec.ls) t.ls = spec.ls;
    return;
  }
  if (role === 'pageTitle') {
    // Nov 18: DM Serif Display is wider than Instrument Serif was, so a title whose longest word is known (the hero titles,
    // wine and bottle names) comes down from the role's size just enough for that word to fit its box (about 0.5 em a
    // letter in the italic; measured 0.47 on average, 0.54 at most). Never shortened, never cut.
    // Dec 2 (Espresso Glass): the moment title (a dish, drink, wine, bottle or lesson page) is its own face; each face
    // has its own letter width (`em`)
    const sp = ctx.moment && th.moment ? th.moment : spec;
    const z0 = sp.z ?? spec.z;
    const fit = t.lw && t.w ? Math.floor(t.w / (t.lw * (sp.em ?? 0.5))) : Infinity;
    Object.assign(t, { ff: sp.ff, fs: sp.fs, z: Math.min(z0, Math.max(34, fit)), lh: sp.lh, ls: sp.ls }); delete t.lw;
    if (th.moment) t.mt = ctx.moment ? 1 : 2; // styles.css sizes the moment title on phones (.ftext.mt-moment)
    if (th.heads) t.hr = 1;
  }
  else if (role === 'cardTitle') {
    // a big title in a card: wrapping inside the card (never one long line that the card cuts off)
    Object.assign(t, { ff: spec.ff, fs: spec.fs, z: spec.z, lh: spec.lh, ls: spec.ls, tb: 1 });
    if (th.heads) t.hr = 2;
    if (t.ar === 'W') { t.ar = 'H'; t.sh = 'F'; }
    // lw stays: on phones the card sizes the title by its longest word (styles.css), so no word is cut
  } else {
    const h = role === 'sectionHeading' || (role === 'cardHeading' && z >= 26) ? th.type.sectionHeading : th.type.cardHeading;
    Object.assign(t, { ff: h.ff, fs: h.fs, z: h.z, lh: h.lh, ls: h.ls, tb: 1 }); delete t.lw;
    if (th.heads) t.hr = h === th.type.sectionHeading ? 3 : 4;
  }
  if (role !== 'pageTitle') numeric(th, t);
  // Dec 2 (Espresso Glass): Home's greeting ("Good afternoon, Marisol") reads as the page's title: the page-title face
  // Dec 4: a custom look's Home greeting is its page-title size (the admin's greeting is its page title)
  if (th.heads && t.n === 'Hello') { Object.assign(t, { z: th.heads.pt[0], lh: '100%' }); t.hr = 1; delete t.lw; }
  if (th.glass && !th.glass.own && t.n === 'Hello') { const pt = th.type.pageTitle; Object.assign(t, { ff: pt.ff, fs: pt.fs, z: 54, lh: '100%', ls: pt.ls, mt: 2 as const }); }
}
/** Dec 2 (Espresso Glass, Tommy likes it): a number on its own, money, a price, a count, a time, a score, "5 of 116", is in
 *  the look's number face (Geist Mono), at a weight it has (500 for anything bolder), with even figures. */
const NUMERIC = /^[\s$€£#@+\-−–~]*\d[\d.,:/%\s×x-]*(?:\s?(?:am|pm|%|oz|ml|min|mins|hr|hrs|days?|°f|°c))?$|^\d+(?:\.\d+)? of \d+\b/i;
function numeric(th: Theme, t: FNode) {
  if (!th.numbers || !t.s || t.s.length > 40 || !NUMERIC.test(t.s.trim())) return;
  t.ff = th.numbers.ff; if (/Bold|ExtraBold|SemiBold/.test(t.fs || '')) t.fs = 'Medium';
  t.ls = '0%';
}
/** Dec 2 (Espresso Glass): a button's label in the look's button face (Geist SemiBold), drawn size kept. Other looks: as
 *  drawn (their button labels were never repainted). */
function buttonFace(th: Theme, t: FNode) {
  if (!th.glass || th.glass.own || t.ff !== ARCHIVO) return; // Dec 4: a look under its own glass keeps its button face
  t.ff = th.type.body.ff; t.fs = 'SemiBold';
}
/** A drawn type colour on a dark panel that is now light glass: the light role's ink twin (Dec 2, Espresso Glass). */
const FLIP: Partial<Record<ColorRole, ColorRole>> = { onInverse: 'ink', onInverseMuted: 'inkMuted', onInverseLabel: 'inkMuted' };
function flipText(th: Theme, hex: string, t: FNode): string | undefined {
  const ref = DRAWN.textOnDark[hex];
  // Dec 4: pure white type on the old dark panel (the Safety thermometer's zone names) is ink on the glass too; it stayed
  // white, white on light glass
  if (!ref && hex === '#FFFFFF') return color(th, 'ink');
  if (!ref) return paint(th, 'textOnLight', hex);
  const [role, step] = ref.split('.') as [ColorRole, string?];
  if (role === 'onInverse' && step === '2') return color(th, 'ink'); // dark type a drawing left on a dark chip
  // the accent on dark (copper): a small capitals label is a muted label (Figma Espresso/Label, Tone=Muted), anything
  // bigger (the Three-Line Drop's "Main") is a heading, in ink
  if (role === 'accentOnDark') return color(th, (t.z || 14) <= 13 && (t.s || '') === (t.s || '').toUpperCase() ? 'inkMuted' : 'ink');
  return color(th, FLIP[role] || role);
}
/** Dec 2 (Espresso Glass): a dark panel that stays dark because a photo (or a video, a drawn glass of wine, a bottle) sits
 *  behind or beside its words: the cinematic heroes and Home's Tonight's focus. */
const photoPanel = (n: FNode) => /^Hero\b/.test(n.n || '') && (n.c || []).some((c) => /^(Hero photo|Video slot|IMG\/|Photo$|Liquid$|Bottle$)/.test(c.n || '') || !!c.f?.some((f) => f.img));

/** Nov 21 (Mise A2): a control, not a surface: a button, or something button-sized (a chip, a filter, a step number).
 *  Cards, bands and heroes drawn in the same dark colour stay the panel. */
const isControl = (n: FNode) => (n.n || '').startsWith('Button') || ((n.h || 0) <= 48 && (n.w || 0) <= 400);

/** Nov 21 (Mise A2: "solid fig only on the one primary button per screen"): the drawn page's main action, as the A2
 *  screens choose it (Figma 04 · Mise, 635:54 / 863:182): Home's Start Next Quiz (Your Training), a dish's Sign Off This
 *  Dish, a cocktail's Open the Spec, a lesson's Next. One per page at most; every other button keeps the look's button. */
function markPrimary(page: { name?: string }, main: FNode) {
  const name = page.name || '';
  const inside = (box: string | ((x: FNode) => boolean), btn: string) => {
    const holder = find(main, (x) => (typeof box === 'string' ? x.n === box : box(x)) && x.t !== 'T');
    return holder ? find(holder, (x) => x.n === btn) : null;
  };
  let hit: FNode | null = null;
  if (/^Recipe · /.test(name)) hit = inside('Buttons', 'Button · Sign Off');
  else if (/^(Classic|Signature) · /.test(name)) hit = find(main, (x) => x.n === 'Button · Open spec');
  else if (main.c?.some((c) => c.n === 'Player' && c.c?.some((x) => x.n === 'Lesson'))) hit = inside('Player', 'Button · Next');
  else hit = inside('Your Training', 'Button · Continue');
  if (hit) hit.pri = 1;
}

/** Dec 2 (Espresso Glass, Mise): one node's glass. Returns the context its children are walked in.
 *   - a dark panel with a photo behind its words (photoPanel) stays dark: everything inside it is kept as painted
 *   - any other dark panel (The Selling Line, Good to Know, the sidebar, a dark button) becomes light glass, and what it
 *     holds is "flipped": its type turns to ink (themeText), raised boxes and chips inside it to light tints
 *   - a light card, band or chip (card, page and wash fills, rounded) becomes glass; a card holds no second glass card
 *   - every button is a capsule (Figma: Button Fig / Glass / Ghost, radius 999), a card's corners 24 (16 under 240 wide) */
const LIGHT_FILLS = new Set<ColorRole>(['card', 'page', 'wash', 'placeholder']);
/** Dec 6 (Tommy, on a custom look, and on Dec 4 on Mise: "the glass being around sections versus objects"): a light box that
 *  holds two or more cards (Not Beer But Asked For, Our Signatures, a story's Values, the Allergy Protocol's steps) is
 *  layout, not a card: its cards are the objects, so they are the glass and the box around them is see-through. Looks
 *  through plain layout boxes (a carousel, a row) to find them; drawn fills, before the page is painted. */
function holdsCards(n: FNode): boolean {
  let k = 0;
  const look = (x: FNode, depth: number) => {
    for (const c of x.c || []) {
      if (c.t === 'T') continue;
      const r = roleOf('fill', solid(c));
      if ((c.r || 0) >= 6 && (c.w || 0) >= 140 && (c.h || 0) >= 60 && !(c.n || '').startsWith('Button') && !!r && (LIGHT_FILLS.has(r) || r === 'accent') && !c.f?.some((f) => f.img)) k++;
      else if (depth < 2 && !solid(c) && !c.f?.some((f) => f.img)) look(c, depth + 1);
    }
  };
  look(n, 0);
  return k >= 2;
}
function glassUp(th: Theme, G: NonNullable<Theme['glass']>, n: FNode, own: string | undefined, bg: string | undefined, light: boolean, ctx: Ctx, inPill: boolean): Ctx {
  const role = roleOf('fill', own);
  const btn = (n.n || '').startsWith('Button');
  const glassFill = (o: number) => [{ c: G.tint || '#FFFFFF', o }]; // Dec 4: a look's own tint (Mise: white)
  const keepImgs = (fills: FNode['f']) => (fills || []).filter((f) => f.img || f.g);
  if (btn) n.r = 999;
  // an allergen pill (Dec 2, Tommy: allergens always clearly visible, then "Do a glassy red"): deep red #8E2F24 at 88 %, its own
  // red glass (styles.css .gl-allergen), white capitals, a capsule. Never white glass, never a tint
  // the Allergen Guide's "Contains" mark is an allergen too: the same red glass, a circle with its white check
  if (n.n === 'Contains' && (role === 'inverse' || role === 'danger')) { n.r = 999; n.f = [{ c: color(th, 'danger'), o: 0.88 }]; n.gl = 4; return ctx; }
  if (role === 'danger' && !btn) { n.r = 999; n.f = [{ c: color(th, 'danger'), o: 0.88 }, ...keepImgs(n.f)]; n.gl = 4; return ctx; }
  if (ctx.keep || bg === ON_PHOTO || n.n === 'Shade') return ctx;
  const dark = role === 'inverse' || role === 'inverseRaised' || role === 'inverseChip';
  if (dark && !ctx.flip && photoPanel(n)) return { ...ctx, keep: true };
  // (strokes are already painted here: a dark panel's own outline colours become the light line)
  const darkEdge = (st?: string) => !!st && [color(th, 'inverseLine'), color(th, 'inverseLine', 1), color(th, 'outlineOnDark'), color(th, 'inverseRaised')].map(up).includes(up(st));
  // (a small dark box that holds buttons, a lesson's Mark Complete / Next Section, is a panel, not a control)
  const panel = !isControl(n) || all(n, (x) => x !== n && (x.n || '').startsWith('Button')).length > 0;
  if (dark && (btn || ctx.flip || panel)) {
    if (darkEdge(n.st)) n.st = color(th, 'line');
    if (btn) { n.f = [...glassFill(G.fill), ...keepImgs(n.f)]; n.gl = 2; return { ...ctx, flip: true }; }
    if (!ctx.flip && !ctx.inGlass) {
      n.f = [...glassFill(G.fill), ...keepImgs(n.f)]; n.gl = 1;
      if ((n.r || 0) > 0) n.r = (n.w || 0) >= 240 ? Math.max(n.r || 0, 24) : Math.max(n.r || 0, 16);
      return { ...ctx, flip: true, inGlass: true };
    }
    n.f = [{ c: role === 'inverseChip' || isControl(n) ? G.chip : G.raised }, ...keepImgs(n.f)];
    return { ...ctx, flip: true };
  }
  if (ctx.flip && role === 'inverseLine') { n.f = [{ c: color(th, 'line') }]; return ctx; }
  // a layout box painted the page colour (no corners): see-through, so the page's light runs behind its cards
  if (role === 'page' && !(n.r || 0) && light) n.f = keepImgs(n.f);
  if (ctx.flip && darkEdge(n.st)) n.st = color(th, 'line');
  // Dec 6 (Tommy, on a row of term cards with one solid copper card: "the glass being around sections versus objects"): an
  // accent card (a key point picked out, a highlight) is glass too, tinted with its accent at 90 %, so a row is one material.
  // Its type keeps the colours it was given on the accent (gl 6, styles.css .gl-accent)
  if (role === 'accent' && light && !btn && !n.tbl && !ctx.inGlass && (n.r || 0) >= 6 && (n.w || 0) >= 120 && (n.h || 0) >= 44 && !n.f?.some((f) => f.img)) {
    const c = n.f?.find((f) => f.c)?.c;
    if (c) { n.f = [{ c, o: 0.9 }]; n.gl = 6; n.r = (n.w || 0) >= 240 ? Math.max(n.r || 0, 24) : Math.max(n.r || 0, 16); return { ...ctx, inGlass: true }; }
  }
  if (role && LIGHT_FILLS.has(role) && light && !n.tbl && !n.f?.some((f) => f.img)) {
    const pill = inPill || ((n.h || 0) <= 36 && (n.w || 0) < 260 && n.r !== undefined && n.r >= (n.h || 0) / 2 - 1);
    if (pill) { n.f = glassFill(G.fill); n.gl = 3; return ctx; }
    if (btn) { n.f = glassFill(G.fill); n.gl = 2; return ctx; }
    if (!ctx.inGlass && (n.r || 0) >= 6 && (n.w || 0) >= 120 && (n.h || 0) >= 44) {
      if (holdsCards(n)) { n.f = keepImgs(n.f); delete n.st; return ctx; } // Dec 6: a box of cards: the cards are the glass
      n.f = glassFill(G.fill); n.gl = 1;
      n.r = (n.w || 0) >= 240 ? Math.max(n.r || 0, 24) : Math.max(n.r || 0, 16);
      return { ...ctx, inGlass: true };
    }
  }
  return ctx;
}

/** Walks a page and paints it in the brand: every drawn colour by its role, every text by its type role. */
function walk(th: Theme, n: FNode, bg: string | undefined, drawnBg: string | undefined, inPill: boolean, ctx: Ctx = { title: null, card: null }): FNode | null {
  if (n.t === 'T' && n.ff === 'Pinyon Script' && th.accentLine === 'tape') {
    // Script lines in a brand without them: dropped (one taped note per screen). An editable one (a cocktail's tagline)
    // stays for Edit Mode, as a label.
    if (!n.ed) return null;
    const dark = isDark(bg) || bg === ON_PHOTO; const l = th.type.label;
    n.eo = 1; n.ff = l.ff; n.fs = l.fs; n.z = 13; n.ls = l.ls; n.lh = '130%';
    n.f = [{ c: dark ? color(th, 'onInverseMuted') : color(th, 'inkMuted') }];
    n.ed = { ...n.ed, u: undefined, ...(dark ? { dk: 1 as const } : {}) };
    return n;
  }
  // Dec 2 (Espresso Glass): a control's drawn states (a filter ticked / not ticked, a tab on / off) are painted too
  if (th.glass && n.meta && (n.meta.on || n.meta.off)) {
    const m = n.meta as { on?: FNode; off?: FNode };
    if (m.on) m.on = walk(th, structuredClone(m.on), bg, drawnBg, inPill, ctx) || m.on;
    if (m.off) m.off = walk(th, structuredClone(m.off), bg, drawnBg, inPill, ctx) || m.off;
  }
  const own = solid(n);
  const light = !isDark(bg) && bg !== ON_PHOTO; // what this node sits on
  // Nov 21 (Mise A2): the screen's one main action (marked by `markPrimary`) is the solid primary button
  if (n.pri && th.primary) {
    const P = th.primary;
    n.f = [{ c: P.fill }]; delete n.st;
    if (th.glass) n.r = 999; // Dec 2 (Espresso Glass): every button is a capsule
    if (th.glass?.own) n.gl = 5; // Dec 4: the look's own main button, with the glass's rim and sheen (styles.css .gl-solid)
    const inkAll = (x: FNode) => { if (x.t === 'T') { x.f = [{ c: P.ink }]; buttonFace(th, x); } (x.c || []).forEach(inkAll); };
    (n.c || []).forEach(inkAll);
    return n;
  }
  // Nov 21 (Mise A2): a "new" tag is the tape, filled, with ink type (7.3:1)
  if (th.newTags && n.n === 'Tag' && n.t !== 'T' && (n.c || []).some((c) => c.t === 'T' && /^(NEW|UPDATED)\b/.test(c.s || ''))) {
    n.f = [{ c: color(th, 'new') }]; delete n.st; delete n.sw;
    for (const c of n.c || []) if (c.t === 'T') { themeText(th, c, color(th, 'new'), drawnBg, true, ctx); c.f = [{ c: color(th, 'onNew') }]; }
    return n;
  }
  // Nov 21 (Mise A2): a progress bar's fill (drawn in the accent) is the look's progress colour, on light or on the panel
  if (th.progress && n.n === 'Progress' && n.t !== 'T') {
    const bar = light ? th.progress.onLight : th.progress.onDark;
    const isAccent = (c?: string) => roleOf('fill', c) === 'accent';
    if (isAccent(own)) n.f = [{ c: bar }];
    for (const c of n.c || []) if (c.t !== 'T' && isAccent(solid(c))) c.f = [{ c: bar }];
  }
  const control = !!th.control && light && n.t !== 'T' && roleOf('fill', own) === 'inverse' && isControl(n);
  if (n.f && n.t !== 'T') n.f = n.f.map((f) => { const p = f.c ? paint(th, 'fill', f.c, light) : undefined; return p ? { ...f, c: p } : f; });
  if (control) n.f = n.f!.map((f) => (f.c === color(th, 'inverse') ? { ...f, c: th.control! } : f));
  if (n.st) n.st = paint(th, 'stroke', n.st, light) || n.st;
  const gctx = th.glass && n.t !== 'T' ? glassUp(th, th.glass, n, own, bg, light, ctx, inPill) : ctx;
  const photoBg = n.t !== 'T' && !own && n.f?.some((f) => f.img) && (n.c || []).some((c) => c.n === 'Shade');
  const here = photoBg ? ON_PHOTO : n.t !== 'T' && own ? (n.f?.find((f) => f.c)?.c || bg) : bg;
  const drawnHere = photoBg ? ON_PHOTO : n.t !== 'T' && own ? own : drawnBg;
  // The main button (drawn as an accent or warning fill): the brand's button, on light or on a dark panel
  const ownRole = roleOf('fill', own);
  if ((n.n || '').startsWith('Button') && (up(own) === drawn('accent') || ownRole === 'danger')) {
    const onDark = isDark(bg);
    n.f = [{ c: color(th, onDark ? 'buttonOnDark' : 'button') }];
    const ink = color(th, onDark ? 'onButtonOnDark' : 'onButton');
    const inkAll = (x: FNode) => { if (x.t === 'T') { x.f = [{ c: ink }]; buttonFace(th, x); } (x.c || []).forEach(inkAll); };
    (n.c || []).forEach(inkAll);
    if (th.glass) { n.r = 999; if (th.glass.own) n.gl = 5; else if (!onDark) { n.f = [{ c: '#FFFFFF', o: th.glass.fill }]; n.gl = 2; } } // Dec 2: a Glass button (Dec 4: a look's own keeps its colour, a capsule with the glass's rim)
    return n;
  }
  const pill = inPill || (n.t !== 'T' && (n.h || 0) <= 30 && (n.w || 0) < 260 && n.r !== undefined && n.r >= (n.h || 0) / 2 - 1);
  if (n.t === 'T') { themeText(th, n, bg, drawnBg, pill, ctx); return n; }
  if (n.edc && isDark(here)) n.edk = 1;
  if (n.ed && (isDark(here) || here === ON_PHOTO)) n.ed = { ...n.ed, dk: 1 };
  // a card: a rounded frame with its own fill or photo (not the hero, which holds the page title)
  const isCard = !pill && (n.r || 0) > 0 && (photoBg || !!own || n.f?.some((f) => f.img)) && !/^(Hero)\b/.test(n.n || '') && (n.w || 0) < 900;
  const lctx = th.glass && n.to && !gctx.link ? { ...gctx, link: true } : gctx;
  const inner = isCard ? { ...lctx, card: (n.w || 0) - ((n.pd?.[1] || 0) + (n.pd?.[3] || 0)) } : lctx;
  if (n.c) n.c = n.c.map((c) => walk(th, c, here, drawnHere, pill, inner)).filter(Boolean) as FNode[];
  // A box holding a card title that's now in a wider face (the Sommelier levels' 172 px Copy): it spans the card, without
  // clipping, so the title wraps inside the card instead of being cut off (Nov 11, "Introdu", "Certifie")
  if (ctx.card && th.type.cardTitle.z !== undefined && n.c?.some((c) => c.t === 'T' && c.tb && c.ff === th.type.cardTitle.ff)) {
    const room = ctx.card - 2 * (n.x ?? 0);
    if ((n.w || 0) < room) { n.w = room; n.sh = 'F'; }
    delete n.clip;
    for (const c of n.c) if (c.t === 'T' && c.tb) c.w = n.w;
  }
  return n;
}

/* ── 4. The cinematic hero, for every brand (Figma 555:586 desktop, 555:388 phone) ─────────────────────────────────────
 * Watch = dark, read = light. Dish, house cocktail, classic cocktail and lesson pages open on a dark panel: the photo (or
 * the lesson's video) bleeds in from the right and fades into the panel; the pills, the accent line, the title, the lead
 * and the facts sit on the dark side. Phones: the photo on top, fading down. The fade is drawn in styles.css from
 * --c-inverse. Built here in drawn colours (role values from `drawn`), then painted by the brand like the rest. */
const HERO_W = 1080, PHOTO_W = 640, COPY_W = HERO_W - PHOTO_W;
const COPY_PD = [52, 8, 52, 52];
/** The hero title: the brand's page title. Drawn as Archivo ExtraBold capitals at one size, smaller only when its longest
 *  word wouldn't fit the copy column (Mise's serif takes over in the walk). */
function heroTitle(t: FNode, inner: number) {
  const s = (t.s || '').toUpperCase();
  const lw = Math.max(...s.split(/[\s/]+/).map((w) => w.length), 1);
  t.s = s; t.ff = 'Archivo'; t.fs = 'ExtraBold'; t.z = Math.max(34, Math.min(52, Math.floor(inner / (lw * 0.74)))); t.lh = '95%'; t.ls = '-1%';
  t.ar = 'H'; t.sh = 'F'; t.w = inner; t.lw = lw;
  t.f = [{ c: drawn('onInverse') }];
}
/** Type drawn for a light page, moved onto the dark panel: ink → light, muted → light muted, labels → the label tone. */
function onDark(n: FNode) {
  if (n.t === 'T') {
    const role = roleOf('textOnLight', solid(n));
    const label = (n.z || 14) <= 12.5 && n.s === (n.s || '').toUpperCase() && /[A-Z]{2}/.test(n.s || '');
    if (role === 'ink') n.f = [{ c: drawn('onInverse') }];
    else if (role === 'inkMuted') n.f = [{ c: drawn(label ? 'onInverseLabel' : 'onInverseMuted') }];
    else if (role === 'accentText') n.f = [{ c: drawn('accentOnDark') }];
    return;
  }
  if (solid(n)) return; // a filled pill or button keeps its own ink
  (n.c || []).forEach(onDark);
}
/** The one accent line above the title: The Baldwin's script line (copper on the dark panel), or Mise's taped note.
 *  Nov 18 (brand guide 05 Type: "One short line, lowercase"; Figma Handwritten note, Style=Taped, 509:87): the note is
 *  lowercase, on the torn tape (public/img/mise-tape.svg, the component's own vector), tilted −1.5° as drawn. */
function accentLine(th: Theme, tag: FNode): FNode {
  if (th.accentLine === 'script') { tag.f = [{ c: drawn('accentOnDark') }]; return tag; }
  const text = (tag.s || '').toLowerCase();
  const a = th.type.accent;
  const note: FNode = {
    t: 'F', n: 'Taped note', lm: 'H', sh: 'H', sv: 'H', pa: 'C', ca: 'C', pd: [9, 18, 7, 18], rot: -1.5,
    f: [{ img: '/img/mise-tape.svg', m: 'FILL' }], // torn painter's tape, stretched to the note
    c: [{ t: 'T', n: 'Note', s: text, ff: a.ff, fs: a.fs, z: a.z, lh: a.lh, f: [{ c: color(th, 'onTape') }], ar: 'W', sh: 'H', sv: 'H', w: 200, h: 26 } as FNode],
  } as FNode;
  if (tag.ed) note.c![0].ed = { ...tag.ed, u: undefined }; // Edit Mode types on the note
  return note;
}
function heroShell(hero: FNode, copy: FNode, media: FNode | null, h: number) {
  hero.n = 'Hero'; hero.lm = 'H'; hero.h = h; hero.w = HERO_W; hero.sh = 'F'; hero.sv = 'H'; hero.r = 22; hero.clip = 1; hero.gap = 0;
  hero.f = [{ c: drawn('inverse') }]; delete hero.st; delete hero.pd;
  copy.n = 'Copy'; copy.lm = 'V'; copy.w = media ? COPY_W : HERO_W; copy.sh = media ? 'L' : 'F'; copy.sv = 'F'; copy.h = h; copy.pa = 'C'; copy.pd = [...COPY_PD]; copy.gap = 16;
  delete copy.clip; delete copy.f;
  if (media) { media.w = PHOTO_W; media.h = h; media.sh = 'F'; media.sv = 'F'; delete media.r; }
  hero.c = media ? [copy, media] : [copy];
}
const heroPhoto = (photo: FNode) => { photo.n = 'Hero photo · ' + (photo.n || '').replace(/^IMG\//, ''); };

/** Classic and house cocktail pages: the drawn hero (photo left, copy right) becomes the cinematic hero. */
function cocktailHero(th: Theme, main: FNode) {
  const hero = find(main, (x) => x.n === 'Hero' && x.lm === 'H');
  const photo = hero?.c?.find((c) => (c.n || '').startsWith('IMG/'));
  const copy = hero?.c?.find((c) => c.n === 'Copy');
  if (!hero || !photo || !copy?.c) return;
  const tag = copy.c.find((c) => c.t === 'T' && c.ff === 'Pinyon Script');
  const title = copy.c.find((c) => c.t === 'T' && c.ff === 'Archivo' && c.fs === 'ExtraBold');
  heroShell(hero, copy, photo, 560); heroPhoto(photo);
  if (tag) copy.c[copy.c.indexOf(tag)] = accentLine(th, tag);
  if (title) heroTitle(title, COPY_W - COPY_PD[1] - COPY_PD[3]);
  // the glass and garnish facts share the narrower copy column (Edit Mode's fields too)
  const stats = copy.c.find((c) => c.n === 'Stats');
  if (stats) { stats.w = COPY_W - COPY_PD[1] - COPY_PD[3]; for (const c of stats.c || []) c.sh = 'L'; }
}

/** Dish pages: the light header (photo left, info right) becomes the cinematic hero, with everything it held: the tags,
 *  the accent line, the name, the description, ingredients, allergens, Sign Off This Dish and Print Spec. */
function dishHero(th: Theme, main: FNode) {
  const header = main.c?.find((c) => c.n === 'Header' && c.lm === 'H');
  const photo = header?.c?.find((c) => (c.n || '').startsWith('IMG/'));
  const info = header?.c?.find((c) => c.n === 'Info');
  if (!header || !photo || !info?.c) return;
  const inner = COPY_W - COPY_PD[1] - COPY_PD[3];
  // the tags: the dark panel's secondary pill (the cocktail hero's "Stirred · spirit-forward")
  for (const tag of all(info, (x) => (x.n || '').startsWith('Tag · ') && x.n !== 'Tag · Signature')) {
    tag.f = [{ c: drawn('inverseChip') }]; delete tag.st; delete tag.sw;
    for (const t of all(tag, (x) => x.t === 'T')) { t.f = [{ c: drawn('onInverseMuted') }]; t.fs = 'Medium'; }
  }
  const titles = info.c.find((c) => c.n === 'Titles');
  const tt = (titles?.c || []).filter((c) => c.t === 'T');
  const tag = tt.find((t) => t.ff === 'Pinyon Script');
  const title = tt.find((t) => t.ff === 'Archivo' && t.fs === 'ExtraBold');
  onDark(info);
  if (title) heroTitle(title, inner);
  if (titles) { titles.sh = 'F'; titles.w = inner; delete titles.clip; titles.gap = 16; }
  if (tag && titles?.c) titles.c[titles.c.indexOf(tag)] = accentLine(th, tag);
  for (const row of info.c) if (row.n === 'Ingredients' || row.n === 'Allergens') { row.w = inner; row.sh = 'F'; }
  // the buttons: the brand's main button on dark, and an outlined one beside it
  const btns = find(info, (x) => x.n === 'Buttons');
  for (const [i, b] of (btns?.c || []).entries()) {
    if (!(b.n || '').startsWith('Button')) continue;
    const ink = drawn(i === 0 ? 'onButton' : 'onInverse');
    if (i === 0) { b.f = [{ c: drawn('button') }]; delete b.st; }
    else { b.f = []; b.st = drawn('outlineOnDark'); b.sw = 1; }
    for (const t of all(b, (x) => x.t === 'T')) t.f = [{ c: ink }];
  }
  if (btns) delete btns.clip;
  heroShell(header, info, photo, 560); heroPhoto(photo);
  info.gap = 14;
}

/** Lesson pages: the video (or the section's photo) and the titles under it become the cinematic hero, across the top of
 *  the page; the reading column and the playlist start below it. A playing video is never covered (styles.css). */
function lessonHero(th: Theme, main: FNode) {
  const player = main.c?.find((c) => c.n === 'Player');
  const lesson = player?.c?.find((c) => c.n === 'Lesson');
  const under = lesson?.c?.find((c) => c.n === 'Under the video');
  if (!player || !lesson?.c || !under) return;
  const media = lesson.c.find((c) => (c.n || '').startsWith('Video slot') || c.n === 'IMG/Section photo') || null;
  lesson.c = lesson.c.filter((c) => c !== media && c !== under);
  const titles = (under.c || []).find((c) => c.n === 'Titles');
  const [kicker, title] = (titles?.c || []).filter((c) => c.t === 'T');
  const credit = (under.c || []).find((c) => c.t === 'T');
  const inner = (media ? COPY_W : HERO_W) - COPY_PD[1] - COPY_PD[3];
  const copy: FNode = { t: 'F', n: 'Copy', w: COPY_W, h: 360, c: [] } as FNode;
  if (kicker) { kicker.f = [{ c: drawn('accentOnDark') }]; kicker.ar = 'H'; kicker.sh = 'F'; kicker.w = inner; copy.c!.push(kicker); }
  // Nov 18 (Mise title moment: one label, one tape note, the italic title, one Archivo line): a look whose accent line is
  // tape gets one note on the lesson opener too. A script look's lesson opener has no accent line, as before.
  if (th.accentLine === 'tape') copy.c!.push(accentLine(th, { t: 'T', n: 'Note', s: LESSON_NOTE, w: 200, h: 26 } as FNode));
  if (title) { heroTitle(title, inner); copy.c!.push(title); }
  if (credit) { credit.f = [{ c: drawn('onInverseMuted') }]; credit.ar = 'H'; credit.sh = 'F'; credit.w = inner; copy.c!.push(credit); }
  if (media?.n === 'IMG/Section photo') heroPhoto(media);
  const hero: FNode = { t: 'F', n: 'Hero', w: HERO_W, h: 360, c: [] } as FNode;
  heroShell(hero, copy, media, 360);
  // the slot's drawn play button and length go (the live player draws its own), so phones lay it out as a plain box
  if (media) { media.w = PHOTO_W; media.h = 360; delete media.c; }
  main.c!.splice(main.c!.indexOf(player), 0, hero);
}
/** The lesson opener's taped note (Mise): the page's own rule, watch the video, then read below it. */
const LESSON_NOTE = 'watch, then read';

/** Which pages get the cinematic hero. */
function cinematic(th: Theme, page: { name?: string }, main: FNode) {
  const name = page.name || '';
  if (/^(Classic|Signature) · /.test(name)) cocktailHero(th, main);
  else if (/^Recipe · /.test(name)) dishHero(th, main);
  else if (main.c?.some((c) => c.n === 'Player' && c.c?.some((x) => x.n === 'Lesson'))) lessonHero(th, main);
}

/** Video cards: the channel line under a video (Anders Erickson, Wine Folly…) is muted ink, not the accent. */
function videoCaptions(th: Theme, n: FNode) {
  const hasPlay = (x: FNode): boolean => x.n === 'Play' || (x.c || []).some((c) => c.n === 'Play');
  if (n.c?.some((c) => c.t !== 'T' && hasPlay(c))) {
    const mute = (x: FNode) => { if (x.t === 'T' && x.ff === th.type.label.ff && up(solid(x)) === up(color(th, 'accentText'))) x.f = [{ c: color(th, 'inkMuted') }]; (x.c || []).forEach(mute); };
    n.c.filter((c) => !hasPlay(c)).forEach(mute);
  }
  (n.c || []).forEach((c) => videoCaptions(th, c));
}

/** The page's headings in reading order: one h1 (the page title), and no level skipped on the way down (an h3 with no h2
 *  above it becomes an h2). A page with no drawn title gets a hidden h1 from PageView (`hasPageTitle`). */
function outlinePage(main: FNode) {
  let last = 1;
  for (const t of all(main, (x) => x.t === 'T' && !!x.hd)) {
    if (t.hd === 1) { last = 1; continue; }
    t.hd = Math.min(t.hd!, last + 1) as 2 | 3;
    last = t.hd;
  }
}
/** Photos (Nov 12 scan): a photo is read out only when it shows the page's own subject, the dish, drink, wine, bottle or
 *  beer the page is about, and then by that name (never the Figma layer name: "shortrib", "Hero photo"). Every other
 *  photo has its caption or title beside it, or is mood, so screen readers skip it (FigmaNode: no `alt`, no role). */
const SUBJECT_PAGES = /^(Recipe|Classic|Signature|Wine list|Wine|Back Bar|Bottle|Beer|Spirit) · /;
function subjectPhoto(page: { name?: string }, main: FNode) {
  if (!SUBJECT_PAGES.test(page.name || '')) return;
  const path = (n: FNode, t: FNode, up: FNode[] = []): FNode[] | null => { if (n === t) return up; for (const c of n.c || []) { const r = path(c, t, [...up, n]); if (r) return r; } return null; };
  const title = find(main, (x) => x.t === 'T' && x.hd === 1);
  const up = title && path(main, title);
  const box = up?.slice(1).reverse().find((a) => /^(Hero|Header)\b/.test(a.n || ''));
  if (!title || !box) return;
  const photos = all(box, (x) => (x.t !== 'T' && x.t !== 'F' && !!x.f?.some((f) => f.img) && !/\bdrawn\b/.test(x.n || '')) || !!(x.meta as { spin?: unknown[] } | undefined)?.spin?.length);
  if (!photos.length || photos.length > 2) return;
  const name = titleCase((title.s || '').replace(/\s+/g, ' ').trim());
  for (const p of photos) p.alt = name;
}

/** Dec 2 (Espresso Glass): the pages whose title is a moment, the name of one thing: a dish, a house cocktail, a classic,
 *  a wine on the list, a bottle, a lesson (spec: "The name at the top of a dish, drink, wine or lesson page"). */
const MOMENT_PAGES = /^(Recipe|Classic|Signature|Wine List|Bottle|Shelf) · /;
const isLesson = (main: FNode) => !!main.c?.some((c) => c.n === 'Player' && c.c?.some((x) => x.n === 'Lesson'));

/** True when the page draws its own h1 (else PageView adds a hidden one, so every page has exactly one). */
export const hasPageTitle = (main: FNode) => !!find(main, (x) => x.t === 'T' && x.hd === 1);

/** A page in the brand: the shared layouts first (in drawn colours), then the brand's paint and type. */
export function themePage<P extends { main: FNode; bg?: string; name?: string }>(page: P, th: Theme = theme()): P {
  if (th.dark && th.lit) { // Dec 4: a look's dark: its light page, darkened by role
    const lit = themePage(page, th.lit);
    const bg = lit.bg === 'transparent' ? 'transparent' : (lit.bg && hexOk(lit.bg) ? (darkenLook({ t: 'F', n: 'Page', w: 1, h: 1, f: [{ c: lit.bg }] } as FNode, th.lit, th).f?.[0]?.c ?? color(th, 'page')) : color(th, 'page'));
    return { ...lit, bg, main: darkenLook(lit.main, th.lit, th) };
  }
  if (th.dark) { const lit = themePage(page, THEMES.mise); return { ...lit, main: darken(lit.main, th.glass) }; } // Dec 2: Mise dark
  const main = structuredClone(page.main);
  const moment = MOMENT_PAGES.test(page.name || '') || isLesson(main);
  cinematic(th, page, main);
  if (th.primary) markPrimary(page, main);
  const title = pageTitle(main);
  // Dec 4: the script lines beside the page title (its own box, or the box around it): sized with the title (heads)
  const titleScripts = new Set<FNode>();
  if (th.heads && title) {
    const parentOf = (n: FNode, x: FNode): FNode | null => { for (const c of n.c || []) { if (c === x) return n; const r = parentOf(c, x); if (r) return r; } return null; };
    const p1 = parentOf(main, title), p2 = p1 ? parentOf(main, p1) : null;
    for (const box of [p1, p2]) for (const c of box?.c || []) for (const x of [c, ...(c.c || [])]) if (x.t === 'T' && x.ff === 'Pinyon Script') titleScripts.add(x);
  }
  const out = walk(th, main, drawn('page'), drawn('page'), false, { title, card: null, outline: true, moment, titleScripts }) || main;
  outlinePage(out);
  subjectPhoto(page, out);
  if (th.quietVideoCaptions) videoCaptions(th, out);
  const bg = paint(th, 'fill', page.bg) || page.bg || color(th, 'page');
  // Dec 2 (Espresso Glass): the page shows the look's light behind it (styles.css body), so its glass has something to show
  return { ...page, bg: th.glass && up(bg) === up(color(th, 'page')) ? 'transparent' : bg, main: out };
}

/** The look's logo in the drawn slot. Nov 17: a look can size the slot to its logo (Testa Barra's wordmark is wider and
 *  shorter than The Baldwin's) and show only the artwork of a file with transparent margins (cropFill). */
function drawnLogoNode(c: FNode, L: NonNullable<Theme['drawnLogo']>): FNode {
  const out: FNode = { ...c, alt: L.alt, f: [...(L.plate ? [{ c: L.plate }] : []), L.crop ? { img: L.src, m: 'FIT', ...cropFill(L.crop) } : { img: L.src, m: 'FIT' }] };
  if (L.w) out.w = L.w;
  if (L.h) out.h = L.h;
  return out;
}
/** A background that shows just the artwork box of a logo file, at uniform scale (the file itself is never changed). */
export function cropFill([x, y, w, h, W, H]: Crop) {
  const pos = (a: number, size: number, full: number) => (full === size ? 0 : (a / (full - size)) * 100);
  return { bs: `${(W / w) * 100}% ${(H / h) * 100}%`, bp: `${pos(x, w, W)}% ${pos(y, h, H)}%` };
}
/** The sidebar in the brand: its logo where the drawn one is, the same paint, and its active-item style. */
const LOGO_INSET = 12; // = the nav items' icon inset
export function themeSidebar(node: FNode, th: Theme = theme()): FNode {
  if (th.dark && th.lit) return darkenLook(themeSidebar(node, th.lit), th.lit, th); // Dec 4: a look's dark sidebar
  if (th.glass?.own) th = { ...th, glass: undefined, primary: undefined }; // Dec 4: a look under glass keeps its own sidebar
  if (th.dark) { // Dec 2 (Mise dark): the light sidebar, darkened, with the logo for dark backgrounds
    const lit = darken(themeSidebar(node, THEMES.mise), th.glass);
    const swap = (x: FNode): FNode => (x.f?.some((f) => f.img === MISE_ON_LIGHT) ? { ...x, f: x.f!.map((f) => (f.img === MISE_ON_LIGHT ? { ...f, img: MISE_ON_DARK } : f)) } : x.c ? { ...x, c: x.c.map(swap) } : x);
    return swap(lit);
  }
  const n = structuredClone(node);
  const logo = th.logo;
  const swapLogo = (x: FNode): FNode => {
    // (the slot takes the logo's own size, so a cropped file keeps its artwork's proportions)
    // Nov 20 (Tommy's screenshot): the mark's left edge lines up with the nav icons (12 px in from the nav items), as the brand guide draws it
    if (logo && x.n === 'Logo') return { ...x, pd: [0, 0, 0, LOGO_INSET], ...(logo.crop ? { w: logo.w + LOGO_INSET, h: logo.h } : {}), c: [{ t: 'R', n: 'IMG/' + logo.alt + ' lockup', alt: logo.alt, w: logo.w, h: logo.h, sh: 'F', sv: 'F', f: [logo.crop ? { img: logo.src, m: 'FIT', ...cropFill(logo.crop) } : { img: logo.src, m: 'FIT' }] } as FNode] };
    // and the demo line under it lines up with the mark, the nav icons and the section labels
    if (logo && x.n === 'Demo pill') return { ...x, pd: [0, 0, 0, LOGO_INSET] };
    // the drawn slot holds the look's own logo, read out by its name (photos without an `alt` are skipped, FigmaNode)
    if (x.n === 'Logo') return { ...x, c: x.c?.map((c) => (c.t === 'R' && th.drawnLogo ? drawnLogoNode(c, th.drawnLogo) : c)) };
    return x.c ? { ...x, c: x.c.map(swapLogo) } : x;
  };
  const out = walk(th, swapLogo(n), drawn('inverse'), drawn('inverse'), false) || n;
  if (th.activeNav === 'tint') {
    // The active nav item: a quiet highlight in the panel's ink, not the accent (Nov 10: the accent is for attention).
    const ink = color(th, 'onInverse');
    const active = (x: FNode) => {
      if ((x.n || '').startsWith('Nav · ') && solid(x)) { x.f = [{ c: ink, o: 0.1 }]; const paintInk = (y: FNode) => { if (y.t === 'T') y.f = [{ c: ink }]; (y.c || []).forEach(paintInk); }; paintInk(x); }
      (x.c || []).forEach(active);
    };
    active(out);
  }
  // Nov 21 (Mise A2): the counts sit on the panel's chip (#3D332E, Bone type 9.9:1). Team Chat's unread count is on the
  // tape (styles.css, with the active item's tint and bar: the item is chosen by the page, not drawn here).
  if (th.sidebarCounts) {
    const chip = th.sidebarCounts.chip;
    const counts = (x: FNode) => { if (x.n === 'Count' && x.t !== 'T' && solid(x)) x.f = [{ c: chip }]; (x.c || []).forEach(counts); };
    counts(out);
  }
  return out;
}

/** Back-compat for the Nov 10 names. */
export const MISE = {
  char: color(THEMES.mise, 'ink'), ash: color(THEMES.mise, 'accentOnDark'), fig: color(THEMES.mise, 'accent'), bone: color(THEMES.mise, 'page'),
};
