import { focusVars, parseFocus, type Focus } from '../lib/focus';
import { fontCss } from '../lib/theme';
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import svgs from '../content/svgs.json';
import { SearchBox } from './SearchBox';
import { VideoEmbed } from './VideoEmbed';
import { useModalKeys } from '../lib/modal';
import type { Video } from '../lib/api';
import { AddRow } from './EditSheet';
import { SpinViewer } from './SpinViewer';
import { QuickCheck } from './QuickCheck';
import { AddVideoButton } from './AddVideo';
import { CompleteToggle } from './CompleteToggle';
import { AssignName, FindBox, TableFinder, TableMarker, controlProps, isActive, useInteract, visibleKids, type Meta } from './interact';
import { ItemChatButton } from '../chat/SendToTeam';
import { BTN, GAP, cardPlan, holderTarget, placeOf, shapeOf, targetOf, withBand, withGutters, wordsOf, type Lookup, type Shape, type Target } from '../chat/sendable';
import { ItemArchiveButton, type Arc } from '../edit/archive';
import { useEditing, useField, type EdBind } from '../edit/state';
import { ChipsEditor, EditText, PhotoTools, SpecEditor, TagsEditor } from '../edit/fields';

// One node of the Figma layout export (see scripts/build-content.mjs).
export type FNode = {
  mk?: number; mkh?: number; // Dec 7 (the alignment gate): phones, how far a small leading marker drops to the middle of the first line of its text (-1: one line, centred); a taller marker's height, for the text beside it
  t: 'F' | 'T' | 'R' | 'E' | 'S';
  n?: string; w: number; h: number; x?: number; y?: number; abs?: 1;
  skipTab?: 1; // clickable, but Tab skips it: it repeats a link right beside it
  arc?: Arc; // a manager can archive this row or card (server/archive.mjs; staff never get it)
  lab?: string; empty?: 1; hdr?: 1; // table cells: column label, an empty allergen cell, the header row (phones stack rows)
  alt?: string; // a photo's spoken name (lib/theme.ts subjectPhoto); a photo without one is decorative
  hd?: 1 | 2 | 3;
  /** Table parts (server/interact.mjs tableRoles): the Food Matrix and Allergen Guide are read as tables. `tblv`: the
   *  table's name, or a cell's spoken value (an allergen mark); `tspan`: columns a cell spans. */
  tbl?: 'table' | 'row' | 'ch' | 'rh' | 'cell'; tblv?: string; tspan?: number; // a heading: rendered as h1–h3 (set by the theme layer from the drawn type; see outlinePage in lib/theme.ts)
  sh?: 'F' | 'H' | 'L'; sv?: 'F' | 'H' | 'L';
  op?: number; rot?: number; to?: string; svg?: string;
  f?: { c?: string; o?: number; img?: string; m?: string; g?: [string, number, number][]; gt?: string; ga?: number; bs?: string; bp?: string }[]; // bs/bp: a logo's artwork box (theme.ts cropFill)
  st?: string; sto?: number; sw?: number; sws?: number[]; dash?: 1; sa?: string;
  r?: number; rs?: number[];
  s?: string; ff?: string; fs?: string; z?: number; lh?: string | number; ls?: string | number; ta?: string; ar?: string; lw?: number; tb?: 1;
  segs?: [number, number, string, string | null][];
  /** Pairings in the words (server/content.mjs linkPairings): each [name, path] links that name to its page. */
  pl?: [string, string][];
  clip?: 1; lm?: 'H' | 'V'; gap?: number; pd?: number[]; pa?: string; ca?: string; wrap?: 1; cg?: number;
  c?: FNode[];
  vid?: Video;
  /** Two-column row (Left / Right) that moves short right-hand cards across to even out the columns. */
  bal?: 1;
  /** A control or filtered layer (see server/interact.mjs). */
  meta?: Meta;
  /** A row's chat button: its distance from the right (the row got a gutter for it; see chat/sendable.ts). */
  gut?: number;
  /** Edit Mode (server/editmode.mjs): a field on this node, a card holding fields, a part shown only while editing. */
  ed?: EdBind; edc?: 1; eo?: 1; edk?: 1;
  /** Nov 21 (Mise A2): the screen's one main action, painted as the look's primary button (lib/theme.ts markPrimary). */
  pri?: 1;
  /** Dec 2 (Espresso Glass, Mise): a glass surface (1 card, 2 button, 3 chip), drawn by styles.css `.glass`; the page's
   *  title (1 the moment title, 2 a page title), sized for phones by styles.css. Set by lib/theme.ts. */
  gl?: 1 | 2 | 3 | 4 | 5 | 6; mt?: 1 | 2; hr?: 1 | 2 | 3 | 4; sx?: 1 | 2; // hr / sx (Dec 4): heading role and script line of a custom look's type scale (lib/theme.ts heads)
  // gl 4: an allergen pill (red glass, styles.css .gl-allergen); gl 5 (Dec 4): a look's own solid button with the glass's rim (.gl-solid);
  // gl 6 (Dec 6): an accent card, glass tinted with the accent (.glass.gl-accent)
};

const TBL_ROLE = { table: 'table', row: 'row', ch: 'columnheader', rh: 'rowheader', cell: 'cell' } as const;
/** A table row that's a link: its row-header cell carries the link (a row can't be a link), stretched over the row. */
const RowLinkContext = createContext<{ to: string; label: string; radius?: CSSProperties['borderRadius']; tab?: number } | null>(null);

/** Which links can go to Team Chat (the page you're on provides it; nothing outside a book page gets chat buttons). */
export const ChatItemsContext = createContext<Lookup | null>(null);
type ChatOn = Target & { shape: Shape };

const isVideoSlot = (n: FNode) => !!n.n && (n.n.startsWith('Video slot') || n.n === 'Player');
const isVideoCard = (n: FNode) => !!n.n && (n.n.startsWith('Video · ') || n.n.startsWith('Item · ') || n.n.startsWith('Wine · '));

/** Live parts of a page: a layer with this name is replaced by the component (e.g. the quiz card). */
export type Slot = (p: { style: CSSProperties; className: string }) => ReactNode;
export const SlotContext = createContext<Record<string, Slot>>({});

/** Which sidebar item is active, so the shared sidebar can highlight it. */
export const NavContext = createContext<string>('Home');
/** True on phones, where rows reflow instead of the page scaling. */
export const CompactContext = createContext(false);
/** Dec 4: inside a wide diagram that swipes sideways on a phone (the service timeline, the thermometer), every part keeps
 *  the size it was drawn at: the phone reflow helpers (.wide, .mid, .big, .fixh) would squeeze it into the card. */
const DiagramContext = createContext(false);
const REFLOW = new Set(['wide', 'mid', 'big', 'fixh']);
/** How much a phone has shrunk the frame we're inside (1 = not shrunk). Text never drops below 11px on screen. */
const ScaleContext = createContext(1);

/** Scales a fixed-layout frame (absolute children) down to fit a narrow column. */
function Scaled({ w, h, outer, children }: { w: number; h: number; outer: CSSProperties; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(1);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setK(Math.min(w >= 300 ? 1.25 : 1, el.clientWidth / w)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [w]);
  return (
    <div ref={ref} style={{ ...outer, width: '100%', maxWidth: w >= 300 ? w * 1.25 : w, height: h * k, position: 'relative' }}>
      <div style={{ width: w, height: h, transform: `scale(${k})`, transformOrigin: 'top left' }}><ScaleContext.Provider value={k}>{children}</ScaleContext.Provider></div>
    </div>
  );
}

const SVGS = svgs as Record<string, string>;

/** An illustration whose viewBox is fitted to its drawn lines, so it sits in the middle of its box. */
function Drawing({ svg, style, className }: { svg: string; style: CSSProperties; className: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current?.querySelector('svg');
    if (!el) return;
    try {
      const b = (el as SVGSVGElement).getBBox();
      if (!b.width || !b.height) return;
      const pad = Math.max(b.width, b.height) * 0.06 + 2;
      el.setAttribute('viewBox', `${b.x - pad} ${b.y - pad} ${b.width + pad * 2} ${b.height + pad * 2}`);
      el.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    } catch { /* not rendered yet */ }
  }, [svg]);
  return <span ref={ref} aria-hidden="true" className={className} style={{ ...style, alignItems: 'center', justifyContent: 'center' }} dangerouslySetInnerHTML={{ __html: svg }} />;
}
// Every look's faces come from one list (src/lib/theme.ts FONTS; Nov 17: Testa Barra's and J.Baldwin's too).
const WEIGHT: Record<string, number> = { Regular: 400, Italic: 400, Medium: 500, SemiBold: 600, Bold: 700, ExtraBold: 800 };
const JUSTIFY: Record<string, string> = { C: 'center', M: 'flex-end', S: 'space-between' };
const ALIGN: Record<string, string> = { C: 'center', M: 'flex-end', B: 'baseline', S: 'stretch' }; // S: the server evens out a grid's rows (content.mjs)

function rgba(hex: string, a = 1) {
  if (a >= 1) return hex;
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function background(node: FNode, st: CSSProperties, cls?: string[]) {
  if (!node.f) return;
  const images: string[] = [];
  const sizes: string[] = [];
  let focus: Focus | null = null;
  let cropAt: string | null = null;
  for (const f of node.f) {
    if (f.img) {
      const p = parseFocus(f.img);
      if (p.x !== 50 || p.y !== 50 || p.z !== 1) focus = p;
      images.push(`url("${p.url}")`);
      sizes.push(f.bs || (f.m === 'FIT' ? 'contain' : f.m === 'TILE' ? 'auto' : 'cover'));
      if (f.bp) cropAt = f.bp;
    } else if (f.g) {
      const stops = f.g.map(([c, a, p]) => `${rgba(c, a)} ${Math.round(p * 100)}%`).join(', ');
      images.push(f.gt === 'GRADIENT_RADIAL' ? `radial-gradient(${stops})` : `linear-gradient(${f.ga ?? 180}deg, ${stops})`);
      sizes.push('cover');
    } else if (f.c) {
      st.backgroundColor = rgba(f.c, f.o ?? 1);
    }
  }
  if (images.length) {
    st.backgroundImage = images.reverse().join(', ');
    st.backgroundSize = sizes.reverse().join(', ');
    st.backgroundPosition = cropAt || (focus ? `${focus.x}% ${focus.y}%` : 'center');
    st.backgroundRepeat = 'no-repeat';
    // Zoomed in: the photo moves to a layer behind the children, so it can scale inside the box (see .f-zoom).
    if (focus && focus.z > 1 && images.length === 1 && cls) {
      Object.assign(st, focusVars(`${focus.url}#f=${focus.x},${focus.y},${focus.z}`));
      st.backgroundImage = undefined; st.backgroundSize = undefined; st.backgroundPosition = undefined; st.backgroundRepeat = undefined;
      cls.push('f-zoom');
    }
  }
}

function boxStyle(node: FNode, parentLm: 'H' | 'V' | undefined, parentH?: number): { st: CSSProperties; cls: string[] } {
  const st: CSSProperties = {};
  const cls: string[] = ['fn'];
  const inFlow = parentLm && !node.abs;
  if (!inFlow) {
    // Absolutely placed inside a fixed-layout frame (or the root).
    if (parentLm !== undefined || node.x !== undefined) {
      st.position = 'absolute';
      st.left = node.x;
      st.top = node.y;
    }
    st.width = node.w;
    st.height = node.t === 'T' ? undefined : node.h;
  } else if (parentLm === 'H') {
    if (node.sh === 'L') { st.flex = '1 1 0'; st.minWidth = 0; cls.push('fill-h'); }
    else if (node.sh === 'F') { st.width = node.w; st.flexShrink = node.w > 140 ? 1 : 0; if (node.w > 220) cls.push('wide'); }
    else st.flex = '0 0 auto';
    // Full-height children (e.g. a hero photo) stretch with the row if it grows.
    if (node.sv === 'F' && parentH && node.h >= parentH - 1) { st.alignSelf = 'stretch'; st.minHeight = node.h; }
    else if (node.sv === 'F') { if (node.lm) st.minHeight = node.h; else st.height = node.h; }
    else if (node.sv === 'L') st.alignSelf = 'stretch';
  } else {
    if (node.sh === 'F') { st.width = node.w; st.maxWidth = '100%'; if (node.w > 220) cls.push('wide'); }
    else if (node.sh === 'L') st.alignSelf = 'stretch';
    // Auto-layout boxes with a set height may grow a little if the browser's text runs taller than Figma's.
    if (node.sv === 'F') { if (node.lm) st.minHeight = node.h; else st.height = node.h; st.flexShrink = 0; }
    else if (node.sv === 'L') st.flex = '1 1 0';
    // Hug-height boxes never shrink below their content (clipped boxes otherwise lose their minimum height).
    else st.flexShrink = 0;
  }
  // Phone helpers: mid-width tiles pair up; small leading markers stay beside their text.
  if (inFlow && parentLm === 'H' && node.t !== 'T' && node.sh === 'F' && node.w >= 150 && node.w <= 300) cls.push('mid');
  // A big hug-width card (e.g. a video card) takes the full width once a phone wraps its row.
  if (inFlow && parentLm === 'H' && node.t !== 'T' && node.sh !== 'F' && node.w >= 300) cls.push('big');
  // (a narrow rail, e.g. a timeline dot and line, counts too)
  if (inFlow && parentLm === 'H' && ((node.t !== 'T' && node.w <= 48 && node.h >= 6 && (node.h <= 48 || node.w <= 24)) || (node.t === 'T' && node.w <= 20 && node.h <= 24))) cls.push('marker');
  if (node.mk !== undefined) { if (node.mk < 0) cls.push('mk-one'); else (st as Record<string, unknown>)['--mk'] = `${node.mk}px`; }
  if (node.mkh) { cls.push('mk-by'); (st as Record<string, unknown>)['--mkh'] = `${node.mkh}px`; }
  if (node.op !== undefined) st.opacity = node.op;
  if (node.rot) { st.transform = `rotate(${-node.rot}deg)`; st.transformOrigin = 'top left'; }
  return { st, cls };
}

function textNode(node: FNode, parentLm: 'H' | 'V' | undefined, key?: number) {
  const { st, cls } = boxStyle(node, parentLm);
  cls.push('ftext');
  if (node.mt) cls.push(node.mt === 1 ? 'mt-moment' : 'mt-title');
  if (node.hr) cls.push('hr-' + node.hr); // Dec 4: a custom look's heading role (styles.css sizes it on phones)
  if (node.sx) cls.push('sx-' + node.sx); // Dec 4: a custom look's script line (1: above the page title)
  st.fontFamily = fontCss(node.ff);
  st.fontWeight = WEIGHT[node.fs || 'Regular'] ?? 400;
  if ((node.fs || '').includes('Italic')) st.fontStyle = 'italic';
  st.fontSize = node.z;
  // Big titles shrink to fit a phone (see .ftext.display in styles.css).
  if ((node.z || 0) >= 36 || node.lw) { cls.push('display'); (st as Record<string, unknown>)['--z'] = `${node.z}px`; if (node.lw) { cls.push('fit'); (st as Record<string, unknown>)['--lw'] = node.lw; } }
  if (node.lh !== undefined) st.lineHeight = typeof node.lh === 'string' ? Number(node.lh.replace('%', '')) / 100 : `${node.lh}px`;
  else st.lineHeight = node.ff === 'Pinyon Script' ? 1.25 : 1.22;
  if (node.ls !== undefined) st.letterSpacing = typeof node.ls === 'string' ? `${Number(node.ls.replace('%', '')) / 100}em` : `${node.ls}px`;
  if (node.ta) st.textAlign = node.ta === 'C' ? 'center' : node.ta === 'R' ? 'right' : 'justify';
  const fill = node.f && node.f.find((f) => f.c);
  if (fill?.c) st.color = rgba(fill.c, fill.o ?? 1);
  if (node.ar === 'W') { st.whiteSpace = 'pre'; cls.push('nowrap'); st.width = undefined; if (parentLm === 'H') st.flex = '0 0 auto'; }
  else st.whiteSpace = 'pre-wrap';
  if (node.tb) (st as Record<string, unknown>).textWrap = 'balance'; // Mise headings: even line breaks
  if (node.ar === 'H' && parentLm && !node.abs && node.sh !== 'F' && node.sh !== 'L') st.width = node.w;
  let content: ReactNode = node.s;
  if (node.segs && node.s) {
    content = node.segs.map(([a, b, style, color], i) => (
      <span key={i} style={{ fontWeight: WEIGHT[style] ?? undefined, fontStyle: style.includes('Italic') ? 'italic' : undefined, color: color || undefined }}>
        {node.s!.slice(a, b)}
      </span>
    ));
  }
  else if (node.pl?.length && node.s) content = withPairLinks(node.s, node.pl);
  return { st, cls, content, key };
}

/** The words with each paired name as a link (Nov 16, Tommy: "any time you have a pair or suggestion … make it a hyperlink"). */
function withPairLinks(s: string, pl: [string, string][]): ReactNode {
  const out: ReactNode[] = [];
  let at = 0;
  for (const [name, to] of pl) {
    const i = s.indexOf(name, at);
    if (i < 0) continue;
    if (i > at) out.push(s.slice(at, i));
    out.push(<PairLink key={i} to={to}>{name}</PairLink>);
    at = i + name.length;
  }
  if (at < s.length) out.push(s.slice(at));
  return out;
}
/** A pairing link. Inside a card or row that's already a link it can't be an <a> (no links in links), so it's a
 *  link-role span that goes to its own page and keeps its own Tab stop; it sits above a table row's stretched link. */
function PairLink({ to, children }: { to: string; children: ReactNode }) {
  const inLink = useContext(InLink);
  const nav = useNavigate();
  if (!inLink) return <Link to={to} className="pair-link">{children}</Link>;
  const go = (e: { preventDefault(): void; stopPropagation(): void }) => { e.preventDefault(); e.stopPropagation(); nav(to); };
  return <span role="link" tabIndex={0} className="pair-link" onClick={go} onKeyDown={(e) => { if (e.key === 'Enter') go(e); }}>{children}</span>;
}

/** The first line of text in a part: its height in px, and whether the part is just one line. */
function firstLine(n: FNode): { h: number; one: boolean } | null {
  if (n.t === 'T') { const z = n.z || 14, h = typeof n.lh === 'number' ? n.lh : z * (typeof n.lh === 'string' ? Number(n.lh.replace('%', '')) / 100 : 1.22); return { h, one: (n.s || '').length < 30 && n.h < h * 1.7 }; }
  const c = (n.c || []).find((x) => !x.abs && x.t !== 'S' && x.t !== 'E'); const f = n.t === 'F' && n.lm && c ? firstLine(c) : null;
  return f && { h: f.h + (n.pd?.[0] || 0) * 2, one: false };
}
/** Dec 7 (the alignment gate): on phones a centred row's text can wrap, so its leading marker (dot, icon, number) sits on the
 *  middle of the first line, not at the top of the row and not halfway down a paragraph. styles.css .mk-one / .mk-by. */
function withMarker(kids: FNode[], row: FNode): FNode[] {
  const [m, t] = kids; if (row.lm !== 'H' || row.ca !== 'C' || !m || !t || m.abs || t.abs || m.t === 'T' || m.w > 48 || m.h < 6 || (m.h > 48 && m.w > 24)) return kids;
  const f = firstLine(t); if (!f) return kids;
  if (f.one) return [{ ...m, mk: -1 }, ...kids.slice(1)];
  return m.h <= f.h + 1 ? [{ ...m, mk: Math.round((f.h - m.h) * 5) / 10 }, ...kids.slice(1)] : [{ ...m, mk: 0 }, { ...t, mkh: m.h }, ...kids.slice(2)];
}
/** Dec 7: words drawn on a circle by hand ("30 / min" on the cleaning timer) are centred in it as one group, in any typeface. */
function inCircles(kids: FNode[]): FNode[] {
  let out = kids;
  for (const e of kids) {
    if (e.t !== 'E' || e.w > 130 || Math.abs(e.w - e.h) > 1 || e.x === undefined || e.y === undefined) continue;
    const on = out.filter((t) => t.t === 'T' && t.x !== undefined && t.y !== undefined && t.x >= e.x! && t.y >= e.y! && t.x + Math.min(t.w, 20) <= e.x! + e.w && t.y + t.h <= e.y! + e.h + 2);
    if (!on.length || on.length > 3) continue;
    // and they read on it: white or ink, whichever stands out more ("min" was grey on red)
    const top = [...out].reverse().find((c) => c.t === 'E' && c.x === e.x && c.y === e.y && c.w === e.w)?.f?.find((x) => x.c)?.c;
    const lum = (h: string) => { const v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
    const ink = top && (1.05 / (lum(top) + 0.05) > (lum(top) + 0.05) / 0.0613 ? '#FFFFFF' : '#1E1C1A');
    const group = { t: 'F', n: 'In circle', x: e.x, y: e.y, w: e.w, h: e.h, lm: 'V', pa: 'C', ca: 'C', gap: 2, c: on.map((t) => ({ ...t, ...(ink ? { f: [{ c: ink }] } : {}), x: undefined, y: undefined, ta: 'C', ar: 'W', sh: 'H', sv: 'H' })) } as FNode;
    out = [...out.filter((t) => !on.includes(t)), group];
  }
  return out;
}

const padX = (n: FNode) => (n.pd ? n.pd[1] + n.pd[3] : 0);
const inFlow = (n: FNode) => (n.c || []).filter((c) => !c.abs);
/** A row whose children fill it edge to edge (so they can share a change in width). */
function packed(n: FNode) {
  const kids = inFlow(n);
  if (n.lm !== 'H' || n.wrap || !kids.length) return false;
  const total = kids.reduce((s, c) => s + c.w, 0) + (n.gap || 0) * (kids.length - 1) + padX(n);
  return Math.abs(total - n.w) <= 4;
}
/** In a packed row, the wider parts (text, columns, tiles) share the change; icons and badges keep their size. */
const shares = (n: FNode, c: FNode) => packed(n) && !c.abs && (c.t === 'F' || c.t === 'T') && c.sh === 'F' && c.w >= 60;
/** In a column, a part that spans its full inner width keeps spanning it. */
function spans(parent: FNode, c: FNode) {
  const inner = parent.w - padX(parent);
  return parent.lm === 'V' && (c.t === 'F' || c.t === 'T') && c.sh === 'F' && !c.abs && inner - c.w >= 0 && inner - c.w <= 4;
}

/** A card at a new width: full-width parts keep spanning it, packed rows share the change. */
function widen(n: FNode, w: number): FNode {
  const grow = w - n.w;
  if (!n.lm || !n.c) return { ...n, w };
  if (n.lm === 'H') {
    const total = n.c.filter((c) => shares(n, c)).reduce((s, c) => s + c.w, 0);
    return { ...n, w, c: n.c.map((c) => (total && shares(n, c) ? widen(c, c.w + (grow * c.w) / total) : c)) };
  }
  return { ...n, w, c: n.c.map((c) => (spans(n, c) ? widen(c, c.w + grow) : c)) };
}

/** The narrowest a card can go before something inside it overflows (fixed-size parts stay fixed). */
function minWidth(n: FNode): number {
  if (!n.lm || !n.c) return n.t === 'T' ? 80 : n.w;
  const kids = inFlow(n);
  if (!kids.length) return padX(n);
  const need = kids.map((c) => (c.sh === 'L' || spans(n, c) || shares(n, c) ? minWidth(c) : c.w));
  if (n.lm === 'H' && !n.wrap) return need.reduce((s, x) => s + x, 0) + (n.gap || 0) * (need.length - 1) + padX(n);
  return Math.max(...need) + padX(n);
}

/** Right-hand cards that read fine full width in the left column. */
const TO_LEFT = ['What’s in it', 'Say it', 'Back to parent', 'Good to know'];
/** Where each original card sits: column (0 left, 1 right) and its original index in its home column. */
type Card = { home: 0 | 1; i: number };
type Layout = [Card[], Card[]];
type Bal = { for: FNode; layout: Layout; best: { layout: Layout; gap: number }; pass: number; done: boolean };

const start = (cols: FNode[]): Layout => [(cols[0].c || []).map((_, i) => ({ home: 0, i })), (cols[1].c || []).map((_, i) => ({ home: 1, i }))];

/**
 * A two-column row. After it renders, the columns are measured; if one runs much longer, the mix of its cards
 * that should leave the smallest gap moves to the end of the other column (at that column's width). It then
 * measures again, up to 3 passes, and keeps the best layout it saw. Cards only move if nothing inside them
 * would overflow at the new width. The first card of each column stays put.
 */
function Balanced({ node, parentLm, parentH }: { node: FNode; parentLm?: 'H' | 'V'; parentH?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const compact = useContext(CompactContext);
  const [st, setSt] = useState<Bal | null>(null);
  const cols = node.c || [];
  const layout = !compact && st?.for === node ? st.layout : null;

  useLayoutEffect(() => {
    if (compact || cols.length !== 2 || (st?.for === node && st.done)) return;
    const row = ref.current?.firstElementChild;
    const els = row ? [row.children[0], row.children[1]] : [];
    if (!els[0] || !els[1]) return;
    const cur = st?.for === node ? st.layout : start(cols);
    const bottom = (el: Element) => [...el.children].reduce((m, c) => Math.max(m, c.getBoundingClientRect().bottom), 0) - el.getBoundingClientRect().top;
    const diff = bottom(els[1]) - bottom(els[0]); // > 0: the right column runs longer
    const gap0 = Math.abs(diff);
    const k = els[0].getBoundingClientRect().width / cols[0].w;
    const best = !st || st.for !== node || gap0 < st.best.gap ? { layout: cur, gap: gap0 } : st.best;
    const pass = st?.for === node ? st.pass + 1 : 1;
    const finish = () => setSt({ for: node, layout: best.layout, best, pass, done: true });
    if (gap0 <= 60 * k || pass > 3) return finish();

    const from: 0 | 1 = diff > 0 ? 1 : 0;
    const to = cols[1 - from];
    const step = ((cols[0].gap || 0) + (cols[1].gap || 0)) * k;
    const ratio = from === 0 ? (cols[0].w / cols[1].w) ** 0.6 : 0.85; // narrower = taller
    const cards = cur[from].map((card, j) => ({ card, j, n: cols[card.home].c![card.i], h: els[from].children[j]?.getBoundingClientRect().height || 0 }))
      .filter(({ j, n, card }) => j > 0 && (from === 1 ? card.home === 0 || TO_LEFT.includes(n.n || '') : minWidth(n) <= to.w));
    let pick: typeof cards = [];
    let bestEst = gap0;
    for (let mask = 1; mask < 1 << cards.length && cards.length <= 8; mask++) {
      const p = cards.filter((_, j) => mask & (1 << j));
      const est = Math.abs(gap0 - p.reduce((s, c) => s + c.h * (1 + ratio) + step, 0));
      if (est < bestEst - 24 * k || (est < bestEst && p.length < pick.length)) { bestEst = est; pick = p; }
    }
    if (!pick.length) return finish();
    const moved = new Set(pick.map((p) => p.card));
    const next: Layout = [[...cur[0]], [...cur[1]]];
    next[from] = cur[from].filter((c) => !moved.has(c));
    const d = cur[1 - from];
    // On the right, "Part of …" stays last.
    const lastN = d.length ? cols[d[d.length - 1].home].c![d[d.length - 1].i].n : '';
    const tail = from === 0 && lastN === 'Back to parent' ? d.length - 1 : d.length;
    next[1 - from] = [...d.slice(0, tail), ...pick.map((p) => p.card), ...d.slice(tail)];
    setSt({ for: node, layout: next, best, pass, done: false });
  }, [node, compact, cols, st]);

  let shown = node;
  if (layout) {
    const place = (side: 0 | 1) => ({ ...cols[side], c: layout[side].map((card) => (card.home === side ? cols[side].c![card.i] : widen(cols[card.home].c![card.i], cols[side].w))) });
    shown = { ...node, c: [place(0), place(1)] };
  }
  return <div ref={ref} style={{ display: 'contents' }}><FigmaNode node={{ ...shown, bal: undefined }} parentLm={parentLm} parentH={parentH} /></div>;
}

/* ---- Carousel: a row named "Carousel · …" scrolls sideways (swipe, or the arrows named "Carousel prev/next"). ---- */
type Carousel = { setEl: (el: HTMLDivElement | null) => void; go: (dir: number) => void; label: string; atStart: boolean; atEnd: boolean };
const CarouselContext = createContext<Carousel | null>(null);
const isCarousel = (n: FNode) => !!n.n && n.n.startsWith('Carousel · ');

function CarouselGroup({ children }: { children: ReactNode }) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [pos, setPos] = useState({ first: 0, shown: 1, total: 0, atStart: true, atEnd: false });
  useEffect(() => {
    if (!el) return;
    const measure = () => {
      const kids = [...el.children] as HTMLElement[];
      if (!kids.length) return;
      const step = kids.length > 1 ? kids[1].offsetLeft - kids[0].offsetLeft : kids[0].offsetWidth;
      const first = Math.round(el.scrollLeft / step);
      const gap = step - kids[0].offsetWidth;
      const shown = Math.max(1, Math.floor((el.clientWidth + gap + 2) / step));
      // The manager's "Add" tile isn't a drink, so it doesn't count.
      const total = kids.filter((k) => !(k.getAttribute('data-name') || k.querySelector('[data-name]')?.getAttribute('data-name') || '').startsWith('Add · ')).length;
      setPos({ first, shown, total, atStart: el.scrollLeft < 4, atEnd: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });

    };
    measure();
    el.addEventListener('scroll', measure, { passive: true });
    const ro = new ResizeObserver(measure); ro.observe(el);
    // Drag with a mouse to swipe (touch and trackpads scroll on their own). Snaps to the nearest card on release.
    let drag: { x: number; left: number; moved: boolean } | null = null;
    const down = (e: PointerEvent) => { if (e.pointerType !== 'mouse' || e.button !== 0) return; drag = { x: e.clientX, left: el.scrollLeft, moved: false }; el.style.scrollSnapType = 'none'; el.style.scrollBehavior = 'auto'; };
    const move = (e: PointerEvent) => { if (!drag) return; const dx = e.clientX - drag.x; if (Math.abs(dx) > 4) { drag.moved = true; el.classList.add('dragging'); } el.scrollLeft = drag.left - dx; };
    const up = () => {
      if (!drag) return; const moved = drag.moved; drag = null; el.classList.remove('dragging');
      const glide = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'; // (Nov 12 scan: honour reduce motion)
      el.style.scrollBehavior = glide;
      const kids = [...el.children] as HTMLElement[]; const step = kids.length > 1 ? kids[1].offsetLeft - kids[0].offsetLeft : el.clientWidth;
      el.scrollTo({ left: Math.round(el.scrollLeft / step) * step, behavior: glide });
      setTimeout(() => { el.style.scrollSnapType = ''; el.style.scrollBehavior = ''; }, 350);
      if (moved) { const stop = (ev: Event) => { ev.preventDefault(); ev.stopPropagation(); }; el.addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => el.removeEventListener('click', stop, { capture: true }), 50); }
    };
    el.addEventListener('pointerdown', down); window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    return () => { el.removeEventListener('scroll', measure); ro.disconnect(); el.removeEventListener('pointerdown', down); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  }, [el]);
  const go = (dir: number) => {
    if (!el) return;
    const kids = [...el.children] as HTMLElement[];
    const step = kids.length > 1 ? kids[1].offsetLeft - kids[0].offsetLeft : el.clientWidth;
    el.scrollBy({ left: dir * step * pos.shown, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  const last = Math.min(pos.first + pos.shown, pos.total);
  const label = pos.total ? (pos.shown > 1 && last > pos.first + 1 ? `${pos.first + 1}–${last} of ${pos.total}` : `${pos.first + 1} of ${pos.total}`) : '';
  return <CarouselContext.Provider value={{ setEl, go, label, atStart: pos.atStart, atEnd: pos.atEnd }}>{children}</CarouselContext.Provider>;
}


/** A video, played in a box over the page (Nov 21, keyboard pass: focus goes into it, stays in it, Escape closes it, and
 *  focus comes back to the play button). */
function VideoModal({ video, onClose }: { video: Video; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useModalKeys(box, true, onClose);
  return createPortal(
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} onClick={(e) => e.stopPropagation()}>
      <div ref={box} className="modal video-modal" role="dialog" aria-modal="true" aria-label="Video">
        <button className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
        <div className="video-frame"><VideoEmbed video={video} /></div>
        {/* keys pressed inside the YouTube player never reach the page, so Tab out of it lands here and goes back to Close */}
        <span className="sr-only" tabIndex={0} onFocus={() => box.current?.querySelector<HTMLElement>('.icon-btn')?.focus()} />
      </div>
    </div>, document.body);
}

export function FigmaNode({ node, parentLm, parentH, rootStyle }: { node: FNode; parentLm?: 'H' | 'V'; parentH?: number; rootStyle?: CSSProperties }) {
  if (node.bal && !rootStyle) return <Balanced node={node} parentLm={parentLm} parentH={parentH} />;
  return <Node node={node} parentLm={parentLm} parentH={parentH} rootStyle={rootStyle} />;
}

function Node({ node: drawn, parentLm, parentH, rootStyle }: { node: FNode; parentLm?: 'H' | 'V'; parentH?: number; rootStyle?: CSSProperties }) {
  const activeNav = useContext(NavContext);
  const compact = useContext(CompactContext);
  const slots = useContext(SlotContext);
  const carousel = useContext(CarouselContext);
  const shrink = useContext(ScaleContext);
  const inLink = useContext(InLink);
  // Nothing inside a page's hero gets its own chat button: the hero is the page itself, and the page has Send to Team
  // (Nov 11, Tommy: "fix this" on a stray button in the Glass box of a cocktail hero).
  const isHero = /^Hero\b/.test(drawn.n || '');
  const chatContext = useContext(ChatItemsContext);
  const chatLookup = isHero ? null : chatContext;
  const live = useInteract();
  const rowLink = useContext(RowLinkContext);
  const [playing, setPlaying] = useState(false);
  const editing = useEditing();
  const ef = useField(editing ? drawn.ed : undefined);
  // A control is drawn in its current state (ticked / empty, selected / plain).
  const m = drawn.meta;
  let node: FNode = m?.on && m.off && live ? { ...(isActive(m, live) ? m.on : m.off), meta: m } : drawn;
  // Edit Mode: a photo shows the one just picked (or none) before it's saved.
  if (ef && node.ed?.t === 'photo' && ef.changed) {
    const v = String(ef.value || '');
    node = v ? { ...node, f: [{ img: v, m: node.ed.fit ? 'FIT' : 'FILL' }], c: undefined, lm: undefined } : { ...node, f: [{ c: '#E7DECF' }], c: undefined, lm: undefined };
  }
  const ctl = controlProps(m, live);

  if (node.c?.some(isCarousel) && !carousel) {
    return <CarouselGroup><Node node={node} parentLm={parentLm} parentH={parentH} rootStyle={rootStyle} /></CarouselGroup>;
  }

  if (node.t === 'T') {
    if (editing && node.ed) { const t = textNode(node, parentLm); return <EditText ed={node.ed} st={t.st} cls={t.cls} />; }
    const { st, cls, content: raw } = textNode(node, parentLm);
    if (shrink < 1 && node.z && node.z * shrink < 11) st.fontSize = 11 / shrink;
    const content = node.n === 'Carousel count' && carousel ? <span aria-live="polite">{carousel.label}</span> : raw;
    const Tag = node.hd && !node.to && !node.tbl ? (`h${node.hd}` as const) : 'div';
    return wrapLink(node, <Tag className={cls.join(' ')} style={st} role={node.tbl ? TBL_ROLE[node.tbl] : undefined} aria-colspan={node.tspan} data-label={node.lab} data-empty={node.empty}>{content}</Tag>, st, cls, inLink);
  }

  const { st, cls: drawnCls } = boxStyle(node, parentLm, parentH);
  const inDiagram = useContext(DiagramContext);
  const cls = inDiagram ? drawnCls.filter((c) => !REFLOW.has(c)) : drawnCls;
  if (rootStyle) Object.assign(st, rootStyle);

  if (node.t === 'S') {
    st.width = node.w; st.height = node.h; st.display = 'inline-flex'; st.flexShrink = 0;
    const svg = node.svg ? SVGS[node.svg] : '';
    // Drawings (glasses, the bowl, the bottle) are centred on what's drawn, not on their canvas.
    if (node.n?.startsWith('Shape · ')) return <Drawing svg={svg} style={st} className={cls.concat('fsvg', 'drawing').join(' ')} />;
    return <span aria-hidden="true" className={cls.concat('fsvg').join(' ')} style={st} dangerouslySetInnerHTML={{ __html: svg }} />;
  }

  // A live component replaces this layer (it keeps the layer's size and place in the layout).
  const slot = node.n ? slots[node.n] : undefined;
  if (slot) {
    const style: CSSProperties = { ...st };
    if (style.height !== undefined) { style.minHeight = style.height; style.height = undefined; style.alignSelf = 'stretch'; }
    return <>{slot({ style, className: cls.join(' ') })}</>;
  }

  // The real search box replaces the drawn one.
  if (node.n === 'Search' && node.lm) return <SearchBox style={st} />;
  // The Back Bar: a real "Find a bottle" box replaces the drawn one.
  if (m?.find) return <FindBox k={m.find} label={m.label || 'Find'} style={st} className={cls.join(' ')} />;
  // A bottle from the spin scanner: drag to turn it.
  if (m?.check?.items?.length) return <QuickCheck data={m.check} style={{ ...st, height: undefined, minHeight: undefined }} className={cls.join(' ')} />;
  if ((m as { complete?: { key: string; done: boolean } } | undefined)?.complete) return <CompleteToggle data={(m as { complete: { key: string; done: boolean } }).complete} />;
  if (m?.spin?.length) {
    const panel = !!m.spinPanel;
    // Edit Mode (Nov 18): Replace Photo, Scan Bottle and Spin Again sit over the spin, as they do over a photo.
    if (editing && node.ed?.t === 'photo') return (
      <div style={{ ...st, position: st.position || 'relative' }} className={[...cls, 'spin-edit'].join(' ')}>
        <SpinViewer frames={m.spin} alt={node.alt || 'Bottle'} panel={panel} style={{ width: '100%', height: '100%' }} />
        <PhotoTools ed={node.ed} />
      </div>
    );
    return <SpinViewer frames={m.spin} alt={node.alt || 'Bottle'} panel={panel} style={st} className={cls.join(' ')} />;
  }
  // Edit in place: a manager's "+ Add" row or tile (staff never get these nodes).
  if (m?.add && node.to) return <AddRow href={node.to} label={m.add.label} tile={m.add.tile} inset={m.add.inset} style={st} className={cls.join(' ')} row={node.tbl === 'row'} />;
  // Floor Plan: the real table finder replaces the drawn box.
  if (m?.finder) return <TableFinder style={st} className={cls.join(' ')} list={m.list || []} />;

  background(node, st, cls);
  if (node.st) {
    const color = rgba(node.st, node.sto ?? 1);
    const style = node.dash ? 'dashed' : 'solid';
    if (node.sws) {
      const [t, r, b, l] = node.sws;
      st.borderStyle = style; st.borderColor = color;
      st.borderWidth = `${t}px ${r}px ${b}px ${l}px`;
    } else st.border = `${node.sw ?? 1}px ${style} ${color}`;
  }
  if (node.t === 'E') st.borderRadius = '50%';
  else if (node.r) st.borderRadius = node.r;
  else if (node.rs) st.borderRadius = node.rs.map((v) => `${v}px`).join(' ');
  if (node.clip) st.overflow = 'hidden';

  if (node.lm) {
    st.display = 'flex';
    st.flexDirection = node.lm === 'H' ? 'row' : 'column';
    cls.push(node.lm === 'H' ? 'fx-h' : 'fx-v');
    if (node.gap) st.gap = node.gap;
    if (node.pd) st.padding = node.pd.map((v) => `${v}px`).join(' ');
    if (node.pa) st.justifyContent = JUSTIFY[node.pa];
    if (node.pa === 'S' && !node.gap) st.columnGap = 8;
    if (node.ca) st.alignItems = ALIGN[node.ca];
    else st.alignItems = 'flex-start';
    if (node.wrap) { st.flexWrap = 'wrap'; st.rowGap = node.cg || 0; st.columnGap = node.gap; }
    if (st.height !== undefined && !inDiagram) cls.push('fixh');
  } else if (node.c) {
    st.position = st.position || 'relative';
    cls.push('fx-abs');
  }

  // Sidebar items: highlight the active section.
  if (node.n?.startsWith('Nav · ')) {
    cls.push('nav-item');
    if (node.n.slice(6) === activeNav) cls.push('is-active');
  }

  const img = node.f?.find((f) => f.img);
  const photo = !!img && node.t !== 'F' && !(editing && node.ed?.t === 'photo'); // with Replace Photo inside, it's a group
  // Photos keep their shape when a phone reflows them (see .fx-v > .fphoto.wide in styles.css; a photo that's a link
  // is drawn as the link, which never had the photo's class).
  if (photo && node.w && node.h) st.aspectRatio = `${node.w} / ${node.h}`;
  // Nov 12 (accessibility): a photo is read out by what it shows (`alt`, set by the theme layer), never its Figma layer
  // name; without one it's decorative (its caption or title sits beside it) and screen readers skip it.
  const role = photo && node.alt ? 'img' : undefined;
  const label = role ? node.alt : undefined;

  if (m?.cls && live) { const c = m.cls[1][String(live.get(m.cls[0], ''))]; if (c) cls.push(c); }
  if (ctl) cls.push('is-ctl');
  if (node.pri) cls.push('is-primary');
  if (node.gl === 4) cls.push('gl-allergen');
  else if (node.gl === 5) cls.push('gl-solid');
  else if (node.gl) cls.push('glass', ...(node.gl === 2 ? ['gl-btn'] : node.gl === 3 ? ['gl-chip'] : node.gl === 6 ? ['gl-accent'] : []));
  // Floor Plan: the area card holding the table someone looked up.
  const table = String(live?.get('table', '') || '');
  if (m?.range && table && Number(table) >= m.range[0] && Number(table) <= m.range[1] && (m.range[0] < 100) === (Number(table) < 100)) cls.push('area-hit');
  const child = (c: FNode) => <FigmaNode node={c} parentLm={node.lm} parentH={node.lm === 'H' ? node.h : undefined} />;
  // Rows that can go to Team Chat get a gutter at their end for the chat button (and so do their table's other rows).
  const shown = visibleKids(node.c, live);
  // Nov 12: a manager's rows also carry an Archive button beside the chat button, so their gutter fits two.
  const arcKids = !inLink && !!shown?.some((c) => c.arc);
  const isRowKid = (c: FNode) => (!!chatLookup && targetOf(c, chatLookup)?.shape === 'row') || (!!c.arc && shapeOf(c) === 'row');
  let laid = shown && !inLink && ((chatLookup && shown.some((c) => c.to)) || arcKids) ? withGutters(shown, node, isRowKid, chatLookup && arcKids ? 2 : 1) : shown;
  const chat = chatLookup && !inLink ? targetOf(node, chatLookup) : null;
  const arcShape = !inLink && node.arc ? shapeOf(node) : null;
  const arc = arcShape && node.arc ? { ...node.arc, shape: arcShape } : null;
  // A card about one thing that isn't a link itself (Cocktail Specs: the name links): it carries the button too.
  const holder = chatLookup && !inLink && !chat ? holderTarget(node, chatLookup) : null;
  const plan = chat?.shape === 'card' || holder || arc?.shape === 'card' ? cardPlan(node) : null;
  if (plan && laid) laid = withBand(laid, plan, (chat || holder) && arc ? 2 : 1);
  if (laid) laid = withMarker(laid, node);
  if (laid && !node.lm) laid = inCircles(laid);
  let kids: ReactNode = laid?.map((c, i) => (
    // Tonight's sections: the name in each row is live (and editable for a signed-in manager).
    m?.assign && c.t === 'T' && c.s === 'Unassigned'
      ? <AssignName key={i} slot={m.assign} node={c} render={child} />
      : <FigmaNode key={c.n ? c.n + i : i} node={c} parentLm={node.lm} parentH={node.lm === 'H' ? node.h : undefined} />
  ));
  if (isHero) kids = <ChatItemsContext.Provider value={null}>{kids}</ChatItemsContext.Provider>;
  // One chat button per item: a holder card carries it, so nothing inside the card gets another (the outermost wins).
  if (holder && plan) kids = <ChatItemsContext.Provider value={null}>{kids}</ChatItemsContext.Provider>;

  // Videos: slots play inline; library cards open a player.
  const extras: ReactNode[] = [];
  if (isVideoSlot(node) && node.vid) {
    // A chapter button (Sear, Braise…) restarts the video at that point.
    const at = Number(live?.get('chapter', '') || 0);
    kids = <div className="video-fill"><VideoEmbed key={at} video={node.vid} start={at} /></div>;
  }
  // Edit Mode: pills, allergens and the spec become editors in place; the hero photo gets Replace Photo.
  if (editing && node.ed) {
    const ed = node.ed;
    if (ed.t === 'tags') kids = <TagsEditor ed={ed} />;
    else if (ed.t === 'chips') { const label = (node.c || []).find((c) => c.t === 'T'); kids = <>{label && child(label)}<ChipsEditor ed={ed} /></>; }
    else if (ed.t === 'spec') {
      const titles = (node.c || []).find((c) => c.n === 'Titles');
      kids = <SpecEditor ed={ed} title={<div className="ed-spec-head">{titles && child(titles)}<span className="ed-spec-note">Changes here update Cocktail Specs and the quizzes</span></div>} />;
      cls.push('ed-spec-card');
    } else if (ed.t === 'photo') { extras.push(<PhotoTools key="photo" ed={ed} />); st.position = st.position || 'relative'; }
  }
  if (editing && node.edc) cls.push('ed-card', ...(node.edk ? ['ed-dark'] : []));
  if (isVideoCard(node) && node.vid) {
    cls.push('has-video');
    extras.push(<button key="play" type="button" className="play-overlay" aria-label={`Play ${node.n!.split(' · ').slice(1).join(' · ')}`} onClick={(e) => { e.preventDefault(); e.stopPropagation(); setPlaying(true); }} />);
  }
  const overlays = (
    <>
      {playing && node.vid && <VideoModal video={node.vid} onClose={() => setPlaying(false)} />}
    </>
  );
  if (holder && plan) {
    cls.push('has-chat', 'chat-card');
    extras.push(<ItemChatButton key="chat" item={{ type: 'page', slug: holder.slug }} title={holder.title} className={'card' + (node.w >= 480 ? ' wide' : '')} style={{ top: plan.top, right: plan.right }} />);
  }
  // A row that isn't a link (Beer & Draft's tap table): its Archive button sits at its end, like a link row's.
  if (arc && !node.to) {
    const at = placeOf(node, arc.shape);
    cls.push('has-chat', 'chat-' + arc.shape);
    extras.push(<ItemArchiveButton key="arc" arc={arc} className={arc.shape + (node.w >= 480 ? ' wide' : '')} style={{ top: at.top, right: at.right }} />);
  }
  if (m?.tables && table && m.tables[table]) { extras.push(<TableMarker key="table" at={m.tables[table]} label={table} />); st.position = st.position || 'relative'; st.overflow = 'hidden'; }
  if (extras.length || playing) kids = <>{kids}{extras}{overlays}</>;
  // Table cells: an allergen mark's words for screen readers; the row header carries its row's link (stretched over the
  // row, so the cell must stay unpositioned).
  if (node.tbl && node.tblv && node.tbl !== 'table') kids = <>{kids}<span className="sr-only">{node.tblv}</span></>;
  if (node.tbl === 'rh' && rowLink) kids = <>{kids}<Link to={rowLink.to} className="row-link" aria-label={rowLink.label} tabIndex={rowLink.tab} style={{ borderRadius: rowLink.radius }} /></>;
  if (extras.length && !st.position) st.position = 'relative';
  if (compact && !node.lm && node.c && node.w > 200 && parentLm && !node.abs && !rootStyle) {
    const { flex, alignSelf, minWidth, flexShrink, ...inner } = st;
    // A photo banner with a text block (Our Story): the photo fills behind, the text flows at its own size.
    const copy = node.c.find((c) => c.n === 'Copy' && c.lm);
    const bgs = node.c.filter((c) => c !== copy && c.w >= node.w - 2 && c.h >= node.h - 2);
    if (copy && bgs.length) {
      const { width, height, ...rest } = inner; void width; void height;
      return (
        <div className={cls.concat('hero-flow').join(' ')} style={{ ...rest, flex, alignSelf, position: 'relative', overflow: 'hidden', width: '100%' }} data-name={node.n}>
          {bgs.map((c, i) => <FigmaNode key={i} node={{ ...c, x: 0, y: 0 }} rootStyle={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />)}
          <div style={{ position: 'relative', padding: '32px 20px' }}><FigmaNode node={{ ...copy, abs: undefined, x: undefined, y: undefined }} parentLm="V" /></div>
        </div>
      );
    }
    // A wide diagram (the service timeline, the thermometer): full size, swipe sideways.
    if (node.w >= 900) {
      const box = <div className={cls.filter((c) => !REFLOW.has(c)).join(' ')} style={{ ...inner, position: 'relative', width: node.w, height: node.h, maxWidth: 'none' }} data-name={node.n}>{kids}</div>;
      return <div className="swipe-x" style={{ flex, alignSelf, width: '100%', overflowX: 'auto', overflowY: 'hidden' }} role="region" aria-label={node.n} tabIndex={0}><DiagramContext.Provider value>{box}</DiagramContext.Provider></div>;
    }
    const box = <div className={cls.join(' ')} style={{ ...inner, position: 'relative', width: node.w, height: node.h, maxWidth: 'none' }} data-name={node.n}>{kids}</div>;
    const scaled = <Scaled w={node.w} h={node.h} outer={{ flex, alignSelf, minWidth, flexShrink }}>{box}</Scaled>;
    return node.to ? wrapLink(node, <div>{scaled}</div>, {}, ['fn'], inLink, chat, arc) : scaled;
  }
  if (carousel && (node.n === 'Carousel prev' || node.n === 'Carousel next')) {
    const prev = node.n === 'Carousel prev';
    const off = prev ? carousel.atStart : carousel.atEnd;
    return (
      <button type="button" className={cls.concat('carousel-btn').join(' ')} style={st} data-name={node.n} disabled={off}
        aria-label={prev ? 'Previous' : 'Next'} onClick={() => carousel.go(prev ? -1 : 1)}>{kids}</button>
    );
  }
  if (carousel && isCarousel(node)) {
    return <div ref={carousel.setEl} className={cls.concat('carousel').join(' ')} style={{ ...st, overflowX: 'auto', overflowY: 'hidden' }} data-name={node.n} tabIndex={(node.c || []).some((c) => c.to) ? undefined : 0} aria-label={node.n!.split(' · ')[1]} role="region">{kids}</div>; // cards that link are stops already
  }
  const el = ctl && !node.to ? (
    <div className={cls.join(' ')} style={st} data-name={node.n} data-label={node.lab} data-empty={node.empty} data-head={node.hdr} aria-label={hasWords(node) ? undefined : node.n?.split(' · ').slice(1).join(' · ') || undefined} {...ctl}>
      {kids}
    </div>
  ) : (
    <div className={cls.join(' ') + (photo ? ' fphoto' : '')} style={st} role={node.tbl ? TBL_ROLE[node.tbl] : role} aria-label={node.tbl === 'table' ? node.tblv : label} aria-colspan={node.tspan} data-name={node.n} data-label={node.lab} data-empty={node.empty} data-head={node.hdr}>
      {kids}
    </div>
  );
  return wrapLink(node, el, st, cls, inLink, chat, arc);
}

// A linked text keeps its own colour from the design (Nov 5: "Full specs on Cocktail Specs →" came out ink on the dark band).
// Linked frames still pass colour down to their texts.
const linkColor = (node: FNode, st: CSSProperties) => (node.t === 'T' && st.color ? st.color : 'inherit');
// One card, one Tab stop (Nov 6, Tommy: "I have to press Tab twice to select the next card"). A link inside another link, or a photo
// that repeats its card's button, stays clickable but Tab skips it.
const InLink = createContext(false);
/** True when a node shows words (a letter in any of its texts). */
const hasWords = (n: FNode): boolean => (n.t === 'T' && /\p{L}/u.test(n.s || '')) || (n.c || []).some(hasWords);
function wrapLink(node: FNode, el: ReactNode, st: CSSProperties, cls: string[], inLink = false, chat: ChatOn | null = null, arc: (Arc & { shape: Shape }) | null = null) {
  if (!node.to) return el;
  const skip = inLink || !!node.skipTab;
  const tabProps = skip ? { tabIndex: -1, ...(node.skipTab ? { 'aria-hidden': true } : {}) } : {};
  const av = (node.meta as { addVideo?: { key: string; title: string } } | undefined)?.addVideo;
  // A table row (Food Matrix, Allergen Guide): the row stays a row, the same box and classes as the link it was drawn as;
  // the link is stretched over it from its row-header cell, and the chat and Archive buttons sit in their own cell.
  if (node.tbl === 'row' && !av && !/^https?:\/\//.test(node.to)) {
    const shape = chat?.shape || arc?.shape;
    const at = shape ? placeOf(node, shape) : null;
    const size = shape ? shape + (node.w >= 480 ? ' wide' : '') : '';
    const rowName = node.n?.includes(' · ') ? node.n.split(' · ').slice(1).join(' · ') : wordsOf(node);
    const tools = !skip && (chat || arc) && at;
    return (
      <div role="row" className={cls.concat('flink', ...(tools ? ['has-chat', 'chat-' + shape] : [])).join(' ')} style={{ ...st, position: st.position || 'relative', display: st.display || 'block', color: linkColor(node, st), textDecoration: 'none' }}
        data-name={node.n} data-label={node.lab} data-head={node.hdr}>
        <RowLinkContext.Provider value={{ to: node.to, label: rowName, radius: st.borderRadius, tab: skip ? -1 : undefined }}>
          <InLink.Provider value={true}>{(el as { props: { children?: ReactNode } }).props.children}</InLink.Provider>
        </RowLinkContext.Provider>
        {tools && (
          <span role="cell" className="row-tools">
            {arc && <ItemArchiveButton arc={arc} className={size + (chat ? ' beside' : '')} style={{ top: at.top, right: at.right + (chat ? BTN + GAP : 0) }} />}
            {chat && <ItemChatButton item={{ type: 'page', slug: chat.slug }} title={chat.title} className={size} style={{ top: at.top, right: at.right }} />}
          </span>
        )}
      </div>
    );
  }
  if (av) return <AddVideoButton pageKey={av.key} title={av.title} style={st} className={cls.join(' ')}>{(el as { props: { children?: ReactNode } }).props.children}</AddVideoButton>;
  // Nov 12 (accessibility, WCAG 2.5.3): a link with words on it is named by those words, so voice control can say what
  // it sees ("Quizzes 101", not "Quizzes"); the layer name only names a link with no words (a photo, an icon).
  const label = node.n?.includes(' · ') && !hasWords(node) ? node.n.split(' · ').slice(1).join(' · ') : undefined;
  // Outside sources (Wine Folly, Vivino, producer sites) open in a new tab.
  if (/^https?:\/\//.test(node.to)) {
    return (
      <a href={node.to} target="_blank" rel="noopener noreferrer" className={cls.concat('flink').join(' ')} style={{ ...st, display: st.display || 'block', color: linkColor(node, st), textDecoration: 'none' }} aria-label={label} data-name={node.n} data-label={node.lab} data-head={node.hdr} {...tabProps}>
        <InLink.Provider value={true}>{(el as { props: { children?: ReactNode } }).props.children}</InLink.Provider>
      </a>
    );
  }
  // An item that can go to Team Chat: its chat button sits inside it (the next Tab stop), shown on hover and focus.
  // Nov 12: a manager's Archive button sits just left of the chat button (or in its place when there's no chat).
  if ((chat || arc) && !skip) {
    const shape = (chat?.shape || arc?.shape)!;
    const at = placeOf(node, shape);
    const size = shape + (node.w >= 480 ? ' wide' : '');
    return (
      <Link to={node.to} className={cls.concat('flink', 'has-chat', 'chat-' + shape).join(' ')} style={{ ...st, position: st.position || 'relative', display: st.display || 'block', color: linkColor(node, st), textDecoration: 'none' }}
        aria-label={wordsOf(node) || label || chat?.title || arc?.n} data-name={node.n} data-label={node.lab} data-head={node.hdr}>
        <InLink.Provider value={true}>{(el as { props: { children?: ReactNode } }).props.children}</InLink.Provider>
        {arc && <ItemArchiveButton arc={arc} className={size + (chat ? ' beside' : '')} style={{ top: at.top, right: at.right + (chat ? BTN + GAP : 0) }} />}
        {chat && <ItemChatButton item={{ type: 'page', slug: chat.slug }} title={chat.title} className={size} style={{ top: at.top, right: at.right }} />}
      </Link>
    );
  }
  return (
    <Link to={node.to} className={cls.concat('flink').join(' ')} style={{ ...st, display: st.display || 'block', color: linkColor(node, st), textDecoration: 'none' }} aria-label={label} data-name={node.n} data-label={node.lab} data-head={node.hdr} {...tabProps}>
      <InLink.Provider value={true}>{(el as { props: { children?: ReactNode } }).props.children}</InLink.Provider>
    </Link>
  );
}
