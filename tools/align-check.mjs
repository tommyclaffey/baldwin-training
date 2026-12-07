// The alignment gate (Dec 6, 2026). Tommy: "we have to figure out how I can get you to center and align things properly."
// Opens screens in headless Chrome and measures what people see: the ink of the letters, numbers and icons, from pixels.
//
//   node tools/align-check.mjs --base http://127.0.0.1:5173 --look baldwin --role manager --mode light --width 402 \
//        --pages /,/tips,/cleanliness --out /tmp/align [--css "extra css"] [--json]
//   exit code 1 when something is off. --out gets findings.json and a close-up per finding.
//
// What fails (kinds):
//   centre    ink in a circle, pill, badge, count, chip or button more than 1 px off the middle, either way (a two-line
//             group, "30 / min", counts as one; tails of letters don't count, so "Egg" and "Owed" share a line)
//   edge      repeated things that almost line up (0.75 to 8 px out), or differ a little in size
//   ragged    rows of words + a control where every control starts somewhere else (a sentence with controls in it)
//   baseline  words beside words that sit on slightly different lines
//   icon      an icon or dot more than 1 px off the middle of the words beside it
//   gap       the same gap, in different sizes, within one group
//   touch     words overlapping or crowding the next thing, tails included; a title within 8 px of what follows it
//   cut       words cut off at the side by their box (an ellipsis is fine)
//   space     two words run together ("SautéStation")
// What is deliberate is written down in ALLOW below, each with its reason.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const sharp = createRequire(import.meta.url)('sharp');
export const DPR = 2;
/** Within 1 px, plus the quarter pixel a 2x screenshot can't tell apart (letters snap to whole device pixels). */
const EASE = process.platform === 'linux' ? .5 : 0; // Linux (CI) snaps letters to whole pixels; Macs and iPhones don't
const TOL = 1.25 + EASE;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Deliberate exceptions: [kind (or *), a piece of the element's path, why]. */
export const ALLOW = [
  ['centre', '[Play', 'a play triangle looks centred when its middle sits a little right'],
  ['icon', '.tc-dot', 'the green "here now" dot sits on the corner of a photo circle, not beside the words'],
  ['centre', '.admin-back', 'not a pill: the frosted band pinned to the foot of the admin menu'],
];

/* ---------------- in the page: what is there ---------------- */
const COLLECT = `(()=>{
const W=innerWidth,H=innerHeight,ids=new Map();const cv=document.createElement('canvas').getContext('2d');
const CS=new Map();const S=e=>{let c=CS.get(e);if(!c){c=getComputedStyle(e);CS.set(e,c)}return c};
const name=e=>{const p=[];for(let a=e,i=0;a&&a!==document.body&&i<5;a=a.parentElement,i++){const c=(a.getAttribute('class')||'').split(/\\s+/).filter(x=>x&&!/^(fn|wide|nowrap|fixh|al-.*)$|^fx-/.test(x)).slice(0,3).join('.');p.unshift((a.dataset&&a.dataset.name?'['+a.dataset.name.slice(0,28)+']':'')+(c?'.'+c:(a.dataset&&a.dataset.name?'':a.tagName.toLowerCase())))}return p.join(' > ')};
const clear=c=>!c||c==='transparent'||/^rgba\\(.*, 0\\)$|\\/ 0\\)$/.test(c);
const shown=e=>{let o=1;for(let a=e;a&&a!==document.documentElement;a=a.parentElement){const c=S(a);if(c.display==='none'||c.visibility==='hidden')return 0;o*=+c.opacity}return o>.15};

const round=e=>{const c=S(e),r=e.getBoundingClientRect();const q=c.borderTopLeftRadius;const v=q.endsWith('%')?parseFloat(q)/100*r.height:parseFloat(q);return v>=Math.min(r.width,r.height)/2-1.5};
const boxed=e=>{const c=S(e);return !clear(c.backgroundColor)||(c.backgroundImage!=='none'&&!c.backgroundImage.includes('url('))||(parseFloat(c.borderTopWidth)>0&&c.borderTopStyle!=='none'&&!clear(c.borderTopColor)&&parseFloat(c.borderBottomWidth)>0&&parseFloat(c.borderLeftWidth)>0)||(parseFloat(c.outlineWidth)>0&&c.outlineStyle!=='none'&&!clear(c.outlineColor))||(c.boxShadow!=='none'&&!/^rgba\\(0, 0, 0, 0\\)/.test(c.boxShadow))};
// nothing painted lies over it there (a see-through link stretched over a row doesn't count)
const hit=(e,x,y)=>{if(x<0||y<0||x>=W||y>=H)return false;for(const t of document.elementsFromPoint(x,y)){if(t===e||e.contains(t)||t.contains(e))return true;if(boxed(t)||/^(IMG|VIDEO|CANVAS|IFRAME)$/.test(t.tagName)||S(t).backgroundImage!=='none')return false}return getComputedStyle(e).pointerEvents==='none'};
const pid=new Map();const P=e=>{if(!pid.has(e))pid.set(e,pid.size);return pid.get(e)};
const all=[...document.body.querySelectorAll('*')].filter(e=>!(e.closest('svg')&&e.tagName!=='svg')&&!e.closest('script,style,noscript,.al-skip'));
// bars, sheets and cards that float over the page: what slides half under them isn't measured
const fl=all.filter(e=>/fixed|sticky/.test(S(e).position)&&boxed(e)&&shown(e)).map(e=>[e,e.getBoundingClientRect()]);const under=(e,r)=>fl.some(([f,q])=>!f.contains(e)&&r.x<q.right&&r.x+r.w>q.left&&r.y<q.bottom&&r.y+r.h>q.top&&!hit(e,(Math.max(r.x,q.left)+Math.min(r.x+r.w,q.right))/2,(Math.max(r.y,q.top)+Math.min(r.y+r.h,q.bottom))/2));
for(const e of document.querySelectorAll('[data-label]'))if(shown(e)){const r=e.getBoundingClientRect();if(under(e,{x:r.left,y:r.top,w:Math.min(r.width,60),h:r.height}))e.classList.add('al-under')}
const items=[],by=new Map();const add=(e,o)=>{o.i=items.length;o.n=name(e);items.push(o);return o};
for(const e of all){const c=S(e);if(c.display==='none'||c.visibility==='hidden')continue;const r=e.getBoundingClientRect();if(r.width<3||r.height<3||r.right<=0||r.left>=W||r.bottom<=0||r.top>=H)continue;if(!shown(e))continue;
 const tag=e.tagName,url=c.backgroundImage.includes('url('),mask=(c.maskImage&&c.maskImage!=='none')||(c.webkitMaskImage&&c.webkitMaskImage!=='none');
 const base={x:r.left,y:r.top,w:r.width,h:r.height};const ok=!under(e,base)&&hit(e,r.left+r.width/2,r.top+r.height/2)&&hit(e,r.left+Math.min(4,r.width/4),r.top+r.height/2)&&hit(e,r.right-Math.min(4,r.width/4),r.top+r.height/2);
 const cut=r.left<-.5||r.top<-.5||r.right>W+.5||r.bottom>H+.5;
 if(tag==='svg'||tag==='IMG'||((url||mask)&&r.width<=48)){const small=r.width<=40&&r.height<=40;if(small&&!ok&&!cut)e.classList.add('al-hide');else if(small)e.classList.add(mask&&tag!=='svg'?'al-mask':'al-ink');else if(tag==='IMG'||tag==='svg'&&r.width>60)e.classList.add('al-hide');by.set(e,add(e,{k:small?'icon':'pic',...base,ok,cut}));continue}
 const bx=boxed(e);const ctl=e.matches('button,select,input,textarea,[role=button],[role=switch],[role=tab],a');if(!ok&&e.matches('input,textarea,select'))e.classList.add('al-hide');const field=e.matches('input:not([type=button]):not([type=submit]),textarea,select');
 if(e.matches('[role=switch]'))continue;if(tag==='INPUT'&&ok&&c.textAlign==='center'&&e.value&&!/checkbox|radio|hidden/.test(e.type)){cv.font=c.fontStyle+' '+c.fontWeight+' '+c.fontSize+' '+c.fontFamily;add(e,{k:'val',...base,ok,cut,t:e.value,asc:cv.measureText(e.value).actualBoundingBoxAscent,cap:cv.measureText('0').actualBoundingBoxAscent})}
 if(bx){const rd=round(e);const kid=!!e.firstElementChild||!!e.textContent.trim();by.set(e,add(e,{k:!kid&&!field&&r.width<=16&&r.height<=16?'dot':'box',...base,ok,cut,rd,ctl,field,tag:tag.toLowerCase(),abs:c.position==='absolute',many:e.querySelectorAll('button,a[href]').length>1,ps:/^"[^"]*[\\p{L}\\p{N}]/u.test(getComputedStyle(e,'::before').content)||/^"[^"]*[\\p{L}\\p{N}]/u.test(getComputedStyle(e,'::after').content)||getComputedStyle(e,'::before').content.startsWith('attr'),jc:c.justifyContent,ta:c.textAlign,t:e.textContent.trim().slice(0,40),dis:e.matches('[disabled]')}))}
}
for(const e of all){for(const n of e.childNodes){if(n.nodeType!==3||!n.textContent.trim())continue;const c=S(e);if(c.visibility==='hidden'||!shown(e)||parseFloat(c.fontSize)<5)continue;
 const g=document.createRange();g.selectNodeContents(n);const q=[...g.getClientRects()].filter(r=>r.width>1.5&&r.height>3);if(!q.length)continue;
 const L=[];for(const r of q){const l=L.find(o=>Math.abs(o.y-r.top)<3);if(l){const R=Math.max(l.x+l.w,r.right);l.x=Math.min(l.x,r.left);l.w=R-l.x}else L.push({x:r.left,y:r.top,w:r.width,h:r.height})}
 const ud=L.some(l=>under(e,l));if(ud)e.classList.add('al-under');
 if(L[0].x<-1||L[0].x+L[0].w>W+1||L[0].y<0||L[L.length-1].y+L[L.length-1].h>H)continue;if(L[0].w<=2||S(e).clip==='rect(0px, 0px, 0px, 0px)'||e.closest('.sr-only,.visually-hidden'))continue;
 cv.font=c.fontStyle+' '+c.fontWeight+' '+c.fontSize+' '+c.fontFamily;const m=cv.measureText('H');const asc=m.fontBoundingBoxAscent,dsc=m.fontBoundingBoxDescent;const s=c.textTransform==='uppercase'?n.textContent.toUpperCase():n.textContent;
 for(const l of L)l.b=l.y+(l.h-(asc+dsc))/2+asc;
 const ov=!ud&&L.every(l=>hit(e,l.x+l.w/2,l.y+l.h/2)&&hit(e,l.x+2,l.y+l.h/2)&&hit(e,l.x+l.w-2,l.y+l.h/2));
 if(ud||!ov&&L.every(l=>!hit(e,l.x+l.w/2,l.y+l.h/2)))e.classList.add('al-under');
 const last=L.reduce((a,l)=>Math.max(a,l.x+l.w),0);let cutBy=0,cutAt=0,sc=-1;for(let a=e;a&&a!==document.body;a=a.parentElement){const q=S(a);if(/auto|scroll/.test(q.overflowX+q.overflowY)){sc=P(a);break}if(!cutBy&&/hidden|clip/.test(q.overflowX)&&q.textOverflow!=='ellipsis'&&q.display!=='inline'&&q.overflowClipMargin==='0px'){const z=a.getBoundingClientRect();const tr=parseFloat(c.fontSize)*(L.length>1?.45:/\\s$/.test(s)?.3:0);if(last-tr>z.right+2&&z.width>8){cutBy=last-z.right;cutAt=z.right}}}
 const o=add(e,{k:'text',flat:/^[A-Za-fhiklmnor-xz0-9 ·.%&’'“”!?:+\\-–—#]+$/.test(s)&&/[A-Za-z0-9]/.test(s)&&!s.includes('Q'),cutBy,cutAt,sc,x:Math.min(...L.map(l=>l.x)),y:L[0].y,w:Math.max(...L.map(l=>l.x+l.w))-Math.min(...L.map(l=>l.x)),h:L[L.length-1].y+L[L.length-1].h-L[0].y,L,cap:m.actualBoundingBoxAscent,fs:parseFloat(c.fontSize),t:s.trim().slice(0,60),raw:s.trim().slice(0,1)+s.trim().slice(-1),ts:/\\s$/.test(s)&&(c.display==='inline'||!!n.nextSibling),ls:/^\\s/.test(s)&&(c.display==='inline'||!!n.previousSibling),ok:ov,em:/\\p{Extended_Pictographic}/u.test(s)&&!/^[\\x00-\\xff]*$/.test(s),blk:(()=>{let a=e;while(a.parentElement&&/^inline/.test(S(a).display)&&S(a).display!=='inline-flex'&&S(a).display!=='inline-grid'&&!/flex|grid/.test(S(a.parentElement).display))a=a.parentElement;return a})(),clip:c.textOverflow==='ellipsis'&&e.scrollWidth>e.clientWidth+1});(by.get(n)||by.set(n,o));}}
// each thing's nearest boxed ancestor, its parent chain (as ids) and its order
for(const [n,o] of by){const e=n.nodeType===3?n.parentElement:n;if(o.sc===undefined){o.sc=-1;for(let a=e;a&&a!==document.body;a=a.parentElement)if(/auto|scroll/.test(S(a).overflowX+S(a).overflowY)){o.sc=P(a);break}}const ch=[];let b=null;for(let a=n.nodeType===3?e:e.parentElement;a&&a!==document.body;a=a.parentElement){ch.push(P(a));const q=by.get(a);if(!b&&q&&q.k==='box')b=q.i}o.in=b;o.up=ch;o.self=P(e);if(o.blk)o.blk=P(o.blk);o.el=n.nodeType===3?'#text':e.tagName+'.'+(e.getAttribute('class')||'').split(/\\s+/).filter(x=>x&&!/^al-|^(on|active|selected|disabled|is-.*)$/.test(x)).join('.')+'['+((e.dataset&&e.dataset.name)||'').replace(/[·:].*/,'')+']';
 o.fix=(()=>{for(let a=e;a&&a!==document.body;a=a.parentElement){const p=S(a).position;if(p==='fixed'||p==='sticky')return P(a)}return -1})();}
for(const o of items)o.up=o.up||[];
// groups: parents with 2+ element children of one kind
const groups=[];for(const e of all){if(e.tagName==='svg'||e.children.length<2||!shown(e))continue;const c=S(e);const k=new Map();for(const x of e.children){const r=x.getBoundingClientRect();if(r.width<4||r.height<4||S(x).position==='absolute'||S(x).position==='fixed'||!shown(x))continue;const key=x.tagName+'.'+(x.getAttribute('class')||'').split(/\\s+/).filter(y=>y&&!/^al-|^(on|active|selected|open|first|last|primary|done|now|late|is-.*)$/.test(y)).sort().join('.')+'['+((x.dataset&&x.dataset.name)||'').replace(/[·:].*/,'').trim()+']';(k.get(key)||k.set(key,[]).get(key)).push({x:r.left,y:r.top,w:r.width,h:r.height,b:boxed(x)})}
 for(const [key,v] of k)if(v.length>1&&v.every(r=>r.x>=-1&&r.x+r.w<=W+1&&r.y>=0&&r.y+r.h<=H))groups.push({n:name(e)+' > '+key.slice(0,60),d:c.display,v,ok:hit(e,v[0].x+v[0].w/2,v[0].y+v[0].h/2)})}
return {items,groups,W,H}})()`;
const N = ':not(#a):not(#b):not(#c)'; // outweighs any !important in the app's styles
const INK = `*${N},*${N}::before,*${N}::after{background:none!important;box-shadow:none!important;border-color:transparent!important;outline-color:transparent!important;text-shadow:none!important;color:#000!important;-webkit-text-fill-color:#000!important;-webkit-text-stroke:0!important;text-decoration-color:transparent!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;caret-color:transparent!important;filter:none!important;mix-blend-mode:normal!important}
html${N}${N}{background:#fff!important}.al-ink${N}${N}{filter:brightness(0)!important}/* what lies under a sheet, menu or bar would show through */.al-under${N}${N},.al-under${N}${N}::before,.al-under${N}${N}::after{color:transparent!important;-webkit-text-fill-color:transparent!important}.al-hide,video,canvas,iframe{visibility:hidden!important}.al-mask${N}${N}{background:#000!important}input[type=checkbox],input[type=radio],progress{visibility:hidden!important}`;
const FREEZE = `*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}`;

/* ---------------- measuring ---------------- */
export async function inkOf(png) {
  const { data, info } = await sharp(png).removeAlpha().greyscale().raw().toBuffer({ resolveWithObject: true });
  const X = info.width, Y = info.height, ch = info.channels;
  /** The box of everything inked inside a CSS-px rectangle, in CSS px (null when there is none). */
  const box = (x, y, w, h) => {
    const x0 = Math.max(0, Math.round(x * DPR)), y0 = Math.max(0, Math.round(y * DPR)), x1 = Math.min(X, Math.round((x + w) * DPR)), y1 = Math.min(Y, Math.round((y + h) * DPR));
    let a = 1e9, b = 1e9, c = -1, d = -1;
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) if (data[(j * X + i) * ch] < 205) { if (i < a) a = i; if (i > c) c = i; if (j < b) b = j; if (j > d) d = j; }
    return c < 0 ? null : { x: a / DPR, y: b / DPR, r: (c + 1) / DPR, b: (d + 1) / DPR };
  };
  /** Do the letters of one line (above its baseline) join the next line's letters, tails included, within 1 px? */
  box.joined = (t, o) => {
    const a = t.L.at(-1), b = o.L[0], x0 = Math.max(0, Math.floor(Math.max(a.ink.x, b.ink.x) * DPR) - 8), x1 = Math.min(X, Math.ceil(Math.min(a.ink.r, b.ink.r) * DPR) + 8), y0 = Math.max(0, Math.floor(a.top * DPR)), y1 = Math.min(Y, Math.ceil(b.bot * DPR)), w = x1 - x0, h = y1 - y0; if (w < 1 || h < 1) return false;
    const on = (i, j) => data[((j + y0) * X + i + x0) * ch] < 150, seen = new Uint8Array(w * h), q = []; const base = Math.round((a.b - 1) * DPR) - y0, goal = Math.round((b.top + (b.bot - b.top) * .55) * DPR) - y0; if (goal <= base) return true;
    for (let j = 0; j <= base; j++) for (let i = 0; i < w; i++) if (on(i, j)) { seen[j * w + i] = 1; q.push(j * w + i); }
    while (q.length) { const k = q.pop(), i = k % w, j = (k / w) | 0; if (j >= goal) return true; for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const u = i + di, v = j + dj; if (u < 0 || v < 0 || u >= w || v >= h || seen[v * w + u] || !on(u, v)) continue; seen[v * w + u] = 1; q.push(v * w + u); } }
    return false;
  };
  return box;
}
const overlap = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0);
const f1 = (v) => Math.round(v * 10) / 10;

export function judge({ items, groups }, ink) {
  const out = []; const hitAllow = (k, n) => ALLOW.some(([kk, s]) => (kk === '*' || kk === k) && n.includes(s));
  const say = (kind, o, msg, off, box, marks) => { if (!hitAllow(kind, o.n)) out.push({ kind, at: o.n, text: o.t || '', msg, off: f1(Math.abs(off)), box: box || [o.x, o.y, o.w, o.h], marks }); };
  // each text line's ink, and the band that counts for the middle: cap height to baseline, tails left out
  for (const t of items) {
    if (t.k === 'text') {
      for (const l of t.L) {
        const q = t.em ? { x: l.x, y: l.b - t.cap, r: l.x + l.w, b: l.b } : ink(l.x - 1, l.y - 2, l.w + 2, l.h + 4); if (!q) continue; // (emoji are coloured: their box)
        l.ink = q; l.top = Math.max(q.y, l.b - t.cap - .5); l.bot = Math.min(q.b, l.b + .25); if (l.bot <= l.top || (t.flat && !t.em && Math.abs(q.b - l.b) < t.fs * .4)) { l.top = Math.max(q.y, q.b - t.cap - 1); l.bot = q.b; } // (no tails: the ink itself)
        if (t.L.length === 1 && t.fs >= 18 && /^\d+$/.test((t.t || '').trim())) { l.top = q.y; l.bot = q.b; } // (big figures have no tails, and some faces draw them taller than the capitals; a small count can have the icon behind it in its ink)
      }
      t.L = t.L.filter((l) => l.ink); if (!t.L.length) { t.gone = true; continue; }
      t.ix = Math.min(...t.L.map((l) => l.ink.x)); t.ir = Math.max(...t.L.map((l) => l.ink.r)); t.it = t.L[0].top; t.ib = t.L[t.L.length - 1].bot; t.fullB = t.L[t.L.length - 1].ink.b; t.fullT = t.L[0].ink.y;
    } else if (t.k === 'icon') { const q = ink(t.x - .5, t.y - .5, t.w + 1, t.h + 1); if (!q) { t.gone = true; continue; } t.ix = q.x; t.ir = q.r; t.it = q.y; t.ib = q.b; t.fullB = q.b; t.fullT = q.y; } else { t.ix = t.x; t.ir = t.x + t.w; t.it = t.y; t.ib = t.y + t.h; t.fullB = t.ib; t.fullT = t.it; }
  }
  const live = items.filter((t) => !t.gone);
  const kids = new Map(); for (const t of live) if (t.in != null) (kids.get(t.in) || kids.set(t.in, []).get(t.in)).push(t);

  // a drawn circle or pill with no content of its own: the words lie on it as siblings
  for (const b of live) if (b.k === 'box' && b.rd && b.h <= 130 && !b.t && !kids.has(b.i) && !b.field) {
    const on = live.filter((t) => (t.k === 'text' || t.k === 'icon') && b.up[0] != null && t.up.slice(0, 3).includes(b.up[0]) && t.ix >= b.x && t.ir <= b.x + b.w && t.it >= b.y && t.ib <= b.y + b.h);
    if (on.length) { kids.set(b.i, on); b.under = true; b.t = on.map((t) => t.t || '').join(' '); }
  }

  // 1 · centred in its circle, pill, badge or button
  for (const b of live) {
    if (b.k !== 'box' || !(b.ok || b.under) || b.cut || b.field || b.many) continue; // (many: a switch or a row of buttons, each measured on its own)
    const circle = b.rd && Math.abs(b.w - b.h) < 3; if (!(circle ? b.h <= 130 : (b.rd || b.tag === 'button' || (b.ctl && b.h <= 60)) && b.h <= 72)) continue;
    const mine = (kids.get(b.i) || []).filter((t) => !(t.k === 'box' && t.abs && !(t.x > b.x && t.x + t.w < b.x + b.w && Math.abs(t.y + t.h / 2 - b.y - b.h / 2) < 4))); // (a count pinned to a corner isn't part of the label; one at its end is)
    const c = mine.filter((t) => t.ok !== false && t.k !== 'pic' && t.ix >= b.x - 1 && t.ir <= b.x + b.w + 1 && t.it >= b.y - 1 && t.ib <= b.y + b.h + 1); if (!c.length || c.some((t) => t.clip)) continue;
    if (mine.length !== c.length || c.some((t) => t.k === 'icon' && live.some((z) => z.abs && z.t && overlap(z.x, z.x + z.w, t.x, t.x + t.w) > 1 && overlap(z.y, z.y + z.h, t.y, t.y + t.h) > 1 && z.i !== b.i && !b.up.includes(z.self)))) continue; // (a count pinned over the icon hides part of it)
    let L = Math.min(...c.map((t) => t.ix)), R = Math.max(...c.map((t) => t.ir)), Tt = Math.min(...c.map((t) => t.it)), B = Math.max(...c.map((t) => t.ib));
    if (b.ps) { const q = ink(b.x + 3, b.y + 2, b.w - 6, b.h - 4); if (q) { L = Math.min(L, q.x); R = Math.max(R, q.r); Tt = Math.min(Tt, q.y); B = Math.max(B, q.b); } } // (words written by the stylesheet)
    const dx = (L + R) / 2 - (b.x + b.w / 2), dy = (Tt + B) / 2 - (b.y + b.h / 2);
    const mixed = c.length > 1 && c.some((t) => t.k !== 'text'); const tolX = mixed ? 2 + EASE : TOL;
    const row = b.w > 120 && L - b.x < 30 && b.x + b.w - R > (L - b.x) * 1.6; // a left-aligned row (menu item, list row), not a centred label
    const spread = c.length > 1 && R - L > b.w * .8 && b.w > 120; // words one end, a control the other
    if (!row && !spread && Math.abs(dx) > tolX) say('centre', b, `${f1(Math.abs(dx))} px too far ${dx > 0 ? 'right' : 'left'}`, dx, null, { c: [(L + R) / 2, (Tt + B) / 2] });
    else if (Math.abs(dy) > TOL) say('centre', b, `${f1(Math.abs(dy))} px too ${dy > 0 ? 'low' : 'high'}`, dy, null, { c: [(L + R) / 2, (Tt + B) / 2] });
  }

  for (const v of live) if (v.k === 'val' && !v.cut) { // what's typed in a centred field (a stepper, a day's amount)
    const q = ink(v.x + 1, v.y + 2, v.w - 2, v.h - 4); if (!q) continue; const dx = (q.x + q.r) / 2 - v.x - v.w / 2, dy = q.y + v.asc - v.cap / 2 - v.y - v.h / 2;
    if (Math.abs(dx) > TOL) say('centre', v, `${f1(Math.abs(dx))} px too far ${dx > 0 ? 'right' : 'left'}`, dx); else if (Math.abs(dy) > TOL) say('centre', v, `${f1(Math.abs(dy))} px too ${dy > 0 ? 'low' : 'high'}`, dy);
  }

  // 2 · repeated things share edges, sizes and gaps
  for (const g of groups) {
    if (!g.ok || hitAllow('edge', g.n)) continue; const v = g.v; const near = (a, lo = .75, hi = 8) => { const d = Math.max(...a) - Math.min(...a); return d > lo && d < hi ? d : 0; };
    const col = v.every((r, i) => !i || r.y >= v[i - 1].y + v[i - 1].h - 1); const line = v.every((r, i) => !i || (r.x >= v[i - 1].x + v[i - 1].w - 1 && overlap(r.y, r.y + r.h, v[0].y, v[0].y + v[0].h) > 0));
    const bb = [Math.min(...v.map((r) => r.x)), Math.min(...v.map((r) => r.y)), Math.max(...v.map((r) => r.x + r.w)), Math.max(...v.map((r) => r.y + r.h))]; const box = [bb[0], bb[1], bb[2] - bb[0], bb[3] - bb[1]];
    if (col) {
      let d = near(v.map((r) => r.x)); if (d && !(near(v.map((r) => r.x + r.w / 2), .75, 1e4))) d = 0; /* a centred column */ if (d) say('edge', g, `left edges ${f1(d)} px apart`, d, box);
      if (v.every((r) => r.b)) { d = near(v.map((r) => r.x + r.w), .75, 5); if (d && v[0].w > 200) say('edge', g, `right edges ${f1(d)} px apart`, d, box); }
      if (v.length > 2) { const gp = v.slice(1).map((r, i) => r.y - v[i].y - v[i].h); const q = near(gp, 1, 8); if (q) say('gap', g, `gaps ${gp.map(f1).join(', ')}`, q, box); }
    } else if (line) {
      if (v.every((r) => r.b)) { let d = near(v.map((r) => r.h), .75, 6); if (d) say('edge', g, `heights ${[...new Set(v.map((r) => f1(r.h)))].join(', ')}`, d, box); else { d = near(v.map((r) => r.y), .75, 6); if (d) say('edge', g, `tops ${f1(d)} px apart`, d, box); } }
      if (v.length > 2) { const gp = v.slice(1).map((r, i) => r.x - v[i].x - v[i].w); const q = near(gp, 1, 6); if (q) say('gap', g, `gaps ${gp.map(f1).join(', ')}`, q, box); }
    }
  }

  // ragged: stacked rows of words + a control, where the controls share no edge
  const rows = new Map();
  for (const b of live) if (b.k === 'box' && b.ok && (b.ctl || b.field) && b.h >= 30 && b.h <= 64 && b.up.length > 1) { const k = b.up[1]; (rows.get(k) || rows.set(k, []).get(k)).push(b); }
  for (const v of rows.values()) {
    const by = new Map(); for (const b of v) (by.get(b.up[0]) || by.set(b.up[0], []).get(b.up[0])).push(b); const one = [...by.values()].filter((q) => q.length === 1).map((q) => q[0]).sort((a, b) => a.y - b.y);
    const worded = one.filter((b) => live.some((t) => t.k === 'text' && t.up[1] === b.up[0] && overlap(t.y, t.y + t.h, b.y, b.y + b.h) > 4)); if (worded.length < 3) continue;
    const sp = (a) => Math.max(...a) - Math.min(...a); if (worded.every((b, i) => !i || b.y >= worded[i - 1].y + worded[i - 1].h - 2) && sp(worded.map((b) => b.x)) > 8 && sp(worded.map((b) => b.x + b.w)) > 8) say('ragged', worded[0], 'controls in a sentence start in different places', sp(worded.map((b) => b.x)), [Math.min(...worded.map((b) => b.x)) - 80, worded[0].y, 260, worded.at(-1).y + worded.at(-1).h - worded[0].y]);
  }

  // 3 · rows share a line (a word in a stack, "WED / 2", is lined up as a stack)
  const texts = live.filter((t) => t.k === 'text' && t.ok); const stacked = (t) => texts.some((z) => z !== t && z.in === t.in && overlap(z.ix, z.ir, t.ix, t.ir) > 3 && (Math.abs(z.it - t.ib) < 14 || Math.abs(t.it - z.ib) < 14) && z.up.slice(0, 3).some((u) => t.up.slice(0, 2).includes(u)));
  for (const a of live) {
    if (a.k === 'box' || a.k === 'pic' || a.ok === false) continue; let best = null;
    for (const t of texts) { if (t === a || t.L.length > 1 || t.in !== a.in || t.fix !== a.fix || t.ix < a.ir - 1) continue; const g = t.ix - a.ir; if (g > 18 || overlap(a.it, a.ib, t.it, t.ib) < 2) continue; if (!t.up.slice(0, 4).some((u) => a.up.slice(0, 4).includes(u))) continue; if (!best || g < best.g) best = { g, t }; }
    if (!best) continue; const t = best.t;
    if (a.k === 'text') { if (a.L.length > 1 || stacked(a) && stacked(t)) continue; const d = a.L[0].b - t.L[0].b; if (Math.abs(d) > TOL && Math.abs(d) < 9) say('baseline', a, `“${a.t}” sits ${f1(Math.abs(d))} px ${d > 0 ? 'lower' : 'higher'} than “${t.t}”`, d, [a.ix - 4, Math.min(a.it, t.it) - 6, t.ir - a.ix + 8, Math.max(a.ib, t.ib) - Math.min(a.it, t.it) + 12]); } else { if (t.up.length && a.h > t.h * 1.9 && a.h > 30) continue; if (live.some((z) => z !== t && z.k === 'text' && z.in === t.in && Math.abs(z.ix - t.ix) < 3 && (Math.abs(z.it - t.ib) < 12 || Math.abs(t.it - z.ib) < 12) && z.up[1] === t.up[1])) continue; const d = (a.it + a.ib) / 2 - (t.it + t.ib) / 2; const lower = !/[A-Z0-9bdfhklt]/.test(t.t); if (!lower && Math.abs(d) > TOL && Math.abs(d) < 12) say('icon', a, `${f1(Math.abs(d))} px too ${d > 0 ? 'low' : 'high'} beside “${t.t}”`, d, [a.x - 4, Math.min(a.y, t.y) - 4, t.ir - a.x + 10, Math.max(a.y + a.h, t.y + t.h) - Math.min(a.y, t.y) + 8]); }
  }

  // 5 · nothing touches, overlaps or runs together
  const solid = live.filter((t) => (t.k === 'text' && t.ok) || (t.k === 'box' && t.ok && t.h <= 90 && t.w < 700) || (t.k === 'icon' && t.ok));
  for (const t of texts) {
    if (t.cutBy && !t.clip && t.ir > t.cutAt - .6) say('cut', t, `“${t.t}” is cut off (${f1(t.cutBy)} px)`, t.cutBy);
    if (t.clip) continue;
    for (const o of solid) {
      if (o === t || o.fix !== t.fix || o.sc !== t.sc || o.i === t.in || t.up.includes(o.self) && o.k === 'box') continue;
      if (o.k === 'text' && (o.in !== t.in || o.blk === t.blk)) continue; if (o.k === 'box' && o.up.includes(t.self)) continue;
      const hx = overlap(t.ix, t.ir, o.ix, o.ir); if (hx < 3) continue;
      const g = o.fullT - t.fullB; if (g < -Math.max(8, t.fs) || g > 8) continue; if (o.fullT < t.fullT + (t.fullB - t.fullT) * .5) continue;
      const title = t.fs >= 28; const min = title && o.k === 'box' ? 8 : o.k === 'box' ? 2 : 1; if (o.k === 'text' && !(g < 1 && ink.joined(t, o))) continue;
      if (g < min - .01 - EASE * 2 || o.k === 'text') say('touch', t, g < 0 ? `“${t.t}” runs ${f1(-g)} px into “${o.t || o.n.split(' > ').pop()}”` : `“${t.t}” is ${f1(g)} px from “${o.t || o.n.split(' > ').pop()}”`, g, [Math.min(t.ix, o.ix) - 6, t.fullT - 6, Math.min(360, Math.max(t.ir, o.ir) - Math.min(t.ix, o.ix) + 12), o.fullB - t.fullT + 12]);
    }
  }
  for (const a of texts) for (const t of texts) { // "SautéStation"
    if (a === t || a.self === t.self && a.el !== '#text' || Math.abs(a.L.at(-1).b - t.L[0].b) > 1 || a.in !== t.in) continue; const z = a.L.at(-1), zi = ink(z.x - 1, z.y, z.w + .4, z.h), y = t.L[0], yi = ink(y.x + .6, y.y, y.w, y.h); if (!zi || !yi || a.ts || t.ls) continue; const g = yi.x - zi.r; if (g < -1.5 || g > a.fs * .17) continue;
    if (/\p{Ll}$/u.test(a.raw) && /^[\p{Lu}\p{N}]/u.test(t.raw)) say('space', a, `“${a.t}${t.t}” needs a space`, 1, [a.ix - 4, a.it - 6, t.ir - a.ix + 8, a.ib - a.it + 12]);
  }
  return out;
}

/** Measures what's on the screen now. `send` is a DevTools call, `ev` evaluates in the page. → { found, png } */
export async function measure({ send, ev }) {
  const shot = async () => Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64');
  // where everything is; a page that moved while it was measured (a font or a list arriving) is measured again
  const where = () => ev(`(()=>{let h=0;for(const e of document.querySelectorAll('body *')){const r=e.getBoundingClientRect();h=(h*31+Math.round(r.x*4)*7+Math.round(r.y*4)*13+Math.round(r.width*4)*17+Math.round(r.height*4))|0}return h+'|'+[...document.fonts].some(f=>f.status==='loading')})()`);
  await ev(`(()=>{if(!document.getElementById('al-freeze')){const s=document.createElement('style');s.id='al-freeze';s.textContent=${JSON.stringify(FREEZE)};document.head.appendChild(s)}return document.fonts.ready.then(()=>1)})()`); await sleep(120);
  for (let go = 1; ; go++) {
    for (let i = 0, was = ''; i < 25; i++) { const is = await where(); if (is === was && is.endsWith('false')) break; was = is; await sleep(120); }
    const at = await where(); const page = await ev(COLLECT); if (!page || !page.items) throw new Error('align-check could not read the page: ' + String(page).slice(0, 300));
    const png = await shot();
    await ev(`(()=>{const s=document.createElement('style');s.id='al-ink';s.textContent=${JSON.stringify(INK)};document.head.appendChild(s);return new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(1))))})()`);
    const bare = await shot(); await ev(`(()=>{document.getElementById('al-ink')?.remove();document.querySelectorAll('.al-under,.al-hide,.al-ink,.al-mask').forEach(e=>e.classList.remove('al-under','al-hide','al-ink','al-mask'))})()`);
    if (go < 4 && (await where()) !== at) { await sleep(300); continue; }
    return { found: judge(page, await inkOf(bare)), png, bare, page };
  }
}

/** One entry per thing: the same misalignment on ten rows or ten pages is one finding. */
export function unique(found) {
  const m = new Map(); for (const f of found) { const k = f.kind + '|' + f.at.replace(/\d+/g, '#') + '|' + (f.kind === 'touch' || f.kind === 'space' ? f.text : ''); const o = m.get(k); if (!o) m.set(k, { ...f, n: 1 }); else { o.n++; if (f.off > o.off) Object.assign(o, f, { n: o.n }); } } return [...m.values()].sort((a, b) => b.n - a.n);
}
export async function crop(png, f, file, zoom = 2) {
  const meta = await sharp(png).metadata(); const pad = 14; let [x, y, w, h] = f.box; x = Math.max(0, x - pad); y = Math.max(0, y - pad); w = Math.min(meta.width / DPR - x, Math.min(420, w + pad * 2)); h = Math.min(meta.height / DPR - y, Math.min(320, h + pad * 2)); if (w < 4 || h < 4) return;
  const W = Math.round(w * DPR * zoom), Hh = Math.round(h * DPR * zoom), z = DPR * zoom; const base = await sharp(png).extract({ left: Math.round(x * DPR), top: Math.round(y * DPR), width: Math.min(meta.width - Math.round(x * DPR), Math.round(w * DPR)), height: Math.min(meta.height - Math.round(y * DPR), Math.round(h * DPR)) }).resize(W, Hh, { kernel: 'nearest' }).png().toBuffer();
  let svg = ''; if (f.marks?.c) { const [bx, by, bw, bh] = f.box; const cx = (bx + bw / 2 - x) * z, cy = (by + bh / 2 - y) * z, ix = (f.marks.c[0] - x) * z, iy = (f.marks.c[1] - y) * z; svg = `<path d="M${cx} 0V${Hh}M0 ${cy}H${W}" stroke="#00B7FF" stroke-width="2"/><path d="M${ix} 0V${Hh}M0 ${iy}H${W}" stroke="#FF2D87" stroke-width="2" stroke-dasharray="6 4"/>`; }
  await sharp(base).composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${Hh}">${svg}</svg>`) }]).png().toFile(file);
}

/* ---------------- a demo, signed in, in a look ---------------- */
export const LARKSPUR = { colors: { page: '#EEF1EC', card: '#F8FAF6', ink: '#17211D', muted: '#4A5751', line: '#C9D2CC', panel: '#1E3A33', onPanel: '#EEF1EC', label: '#A9BDB4', accentDark: '#D9B26A', onAccentDark: '#17211D', accentLight: '#2E6B5B', onAccentLight: '#FFFFFF' }, fonts: { heading: 'Playfair Display', accent: 'Playfair Display', body: 'Work Sans', headingCase: 'title' }, name: 'Larkspur Kitchen' };
export async function openDemo({ base, look = 'mise', role = 'employee', mode = 'light', width = 402, height, chrome = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }) {
  const { startChrome } = await import('../test/helpers.mjs'); const { proc, port, profile } = await startChrome(chrome, { profilePrefix: 'align-' }); if (!port) throw new Error('Chrome did not start');
  let ws; for (let i = 0; i < 80 && !ws; i++) { try { const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((x) => x.type === 'page'); if (t) ws = new WebSocket(t.webSocketDebuggerUrl); } catch { await sleep(100); } }
  if (ws.readyState !== 1) await new Promise((r) => ws.addEventListener('open', r)); let id = 0; const pend = new Map();
  ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
  const send = (method, params = {}) => Promise.race([new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); }), new Promise((r) => { setTimeout(() => r({ lost: method }), 30000).unref(); })]);
  const ev = async (x) => { const q = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); return q.result?.exceptionDetails ? 'ERR ' + (q.result.exceptionDetails.exception?.description || '').slice(0, 400) : q.result?.result?.value; };
  const size = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: DPR, mobile: w < 700 });
  const until = async (x, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (await ev(x)) return true; await sleep(100); } return false; };
  const go = async (u, ms = 500) => { await ev('window.__old=1'); await send('Page.navigate', { url: base + u }); await until(`!window.__old&&document.readyState==='complete'&&!!document.querySelector('main,.auth-card,.admin-main,.content')`); await sleep(ms); await ev(`Promise.race([document.fonts.ready.then(()=>1),new Promise(r=>setTimeout(r,4000))])`); await clear(); };
  // the demo's welcome card and tour are out of the way, and nothing thinks a dialog is open (or the tab bar hides)
  const clear = () => ev(`(()=>{[...document.querySelectorAll('.dw button')].find(x=>x.textContent==='Explore on My Own')?.click();document.querySelectorAll('.dw,.dw-scrim,.tour-card').forEach(e=>e.style.setProperty('display','none','important'));document.querySelectorAll('.dw[aria-modal]').forEach(e=>e.removeAttribute('aria-modal'));if(!document.querySelector('.menu-open'))document.body.classList.remove('menu-lock')})()`);
  const click = (t) => ev(`(()=>{const x=[...document.querySelectorAll('button,a,summary,[role=button]')].find(x=>(x.textContent.trim().startsWith(${JSON.stringify(t)})||x.getAttribute('aria-label')===${JSON.stringify(t)})&&x.offsetWidth);x?.click();return !!x})()`);
  const close = async () => { try { ws.close(); } catch { /* gone */ } proc.kill(); await sleep(300); try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* busy */ } };
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable'); const r = () => (Math.random() * 250) | 0; await send('Network.setExtraHTTPHeaders', { headers: { 'X-Forwarded-For': `10.${r()}.${r()}.${r()}` } });
  await size(width, height || (width < 700 ? 1800 : 1500));
  const mise = look === 'mise', web = look === 'website'; await go(mise ? '/demo/mise' : '/demo', 200);
  const who = await ev(`(async()=>{const H={'Content-Type':'application/json','X-BT':'1'};const s=await fetch('/api/demo/start',{method:'POST',headers:H,body:JSON.stringify({role:'${web ? 'manager' : role}',demo:'${mise ? 'mise' : 'baldwin'}'})});if(!s.ok)return 'ERR '+s.status;sessionStorage.setItem('bt-demo-tab','1');let id='${look}';
    if(${web}){const l=await (await fetch('/api/your-look/blank',{method:'POST',headers:H})).json();await fetch('/api/your-look/looks/'+l.id,{method:'PATCH',headers:H,body:JSON.stringify(${JSON.stringify(LARKSPUR)})});const c=document.createElement('canvas');c.width=480;c.height=96;const g=c.getContext('2d');g.fillStyle='#fff';g.font='64px serif';g.fillText('Larkspur',8,70);const bin=await new Promise(r=>c.toBlob(r));await fetch('/api/your-look/looks/'+l.id+'/logo?variant=dark',{method:'POST',headers:{'X-BT':'1','Content-Type':'image/png'},body:bin});const a=await fetch('/api/your-look/looks/'+l.id+'/apply',{method:'POST',headers:H,body:JSON.stringify({scope:'store'})});if(!a.ok)return 'ERR apply '+a.status;id=l.id}
    localStorage.setItem(${mise}?'mise-theme':'look-theme:'+id,'${mode}');return String(id)})()`);
  if (!who || String(who).startsWith('ERR')) { await close(); throw new Error(`demo ${look}: ${who}`); }
  await send('Network.setExtraHTTPHeaders', { headers: {} }); // (on every request it blocks the web fonts)
  await go(mise || web || look === 'baldwin' ? '/' : '/?brand=' + look, 900);
  return { send, ev, go, clear, click, size, until, close, measure: () => clear().then(() => measure({ send, ev })) };
}

/* ---------------- command line ---------------- */
/* Put back the two old mistakes, to prove the gate still sees them. */
export const BREAK = { pill: '.tip-title + .tip-detailtop{margin-top:0!important}' };
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = {}; for (let i = 2; i < process.argv.length; i++) if (process.argv[i].startsWith('--')) a[process.argv[i].slice(2)] = process.argv[i + 1]?.startsWith('--') || process.argv[i + 1] == null ? true : process.argv[++i];
  const b = await openDemo({ base: a.base, look: a.look, role: a.role, mode: a.mode, width: +(a.width || 402), height: a.height ? +a.height : undefined }); const all = [];
  for (const p of String(a.pages || '/').split(',')) {
    await b.go(p); if (a.css) { await b.ev(`(()=>{const s=document.createElement('style');s.textContent=${JSON.stringify(a.css)};document.head.appendChild(s)})()`); await sleep(150); }
    const m = await b.measure(); const u = unique(m.found); for (const f of u) { f.page = p; all.push(f); }
    if (a.out) { fs.mkdirSync(a.out, { recursive: true }); for (const [i, f] of u.entries()) { f.crop = `${p.replace(/\W+/g, '-')}-${i}-${f.kind}.png`; await crop(m.png, f, path.join(a.out, f.crop)).catch(() => {}); } if (a.full) { fs.writeFileSync(path.join(a.out, p.replace(/\W+/g, '-') + '-page.png'), m.png); fs.writeFileSync(path.join(a.out, p.replace(/\W+/g, '-') + '-ink.png'), m.bare); } }
  }
  await b.close(); if (a.out) fs.writeFileSync(path.join(a.out, 'findings.json'), JSON.stringify(all, null, 1));
  for (const f of all) console.log(`${f.kind.padEnd(8)} ${String(f.n).padStart(3)}×  ${f.page}  ${f.text ? `“${f.text.slice(0, 30)}” ` : ''}${f.msg}\n            ${f.at}`);
  console.log(all.length ? `${all.length} things out of line` : 'Everything lines up'); process.exit(all.length ? 1 : 0);
}
