// Tips → Year (Dec 6, Figma 55b, approved by Tommy). The estimate (server/tipyear.mjs), the What If sums (src/tips/whatif.ts),
// the privacy rules, and the screens in a browser at 402 and 1440, with their alignment measured.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { startServer, startChrome } from './helpers.mjs';
import { migrateTips } from '../server/tipsdb.mjs';
import { addDays, dayOf, dropTipsOf, regularShifts } from '../server/tips.mjs';
import { calendar, yearPage, saveSettings, trendOf } from '../server/tipyear.mjs';
import * as W from '../src/tips/whatif.ts';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const U = { id: 1, company_id: 1, jobs: '[]' };
/** A person with these shifts: [day, dollars, tip-out, part]. */
function book(shifts) {
  const db = new DatabaseSync(':memory:'); migrateTips(db);
  for (const [day, total, out = 0, part = 'dinner', u = 1, co = 1] of shifts) db.prepare("INSERT INTO tip_shifts(company_id, user_id, day, part, total_cents, tipout_cents, minutes, created_at) VALUES (?,?,?,?,?,?,360,'')").run(co, u, day, part, total * 100, out * 100);
  return db;
}
const weekly = (from, to, dollars, out = 0) => { const a = []; for (let d = from; d <= to; d = addDays(d, 7)) a.push([d, dollars, out]); return a; };

test('the calendar: weeks left, the window, when the estimate shows; December, the last day, a leap year', () => {
  assert.deepEqual(calendar('2026-08-02', '2025-03-01'), { from: '2026-06-08', days: 56, daysLeft: 151, weeksLeft: 151 / 7, fullWeeks: 21, readyOn: '2025-03-29', daysToReady: 0 });
  assert.equal(calendar('2026-12-06', '2026-01-01').fullWeeks, 3); // 25 days
  assert.equal(calendar('2026-12-25', '2026-01-01').fullWeeks, 0);
  const last = calendar('2026-12-31', '2026-01-01'); assert.equal(last.daysLeft, 0); assert.equal(last.fullWeeks, 0);
  assert.equal(calendar('2028-01-01', '2028-01-01').daysLeft, 365, 'leap year'); assert.equal(calendar('2027-01-01', '2027-01-01').daysLeft, 364);
  assert.equal(calendar('2028-02-28', '2027-01-01').daysLeft - calendar('2028-03-01', '2027-01-01').daysLeft, 2, 'Feb 29 counts');
  const early = calendar('2026-08-03', '2026-07-20'); assert.equal(early.days, 15); assert.equal(early.daysToReady, 14); assert.equal(early.readyOn, '2026-08-17');
  assert.equal(calendar('2026-08-17', '2026-07-20').daysToReady, 0);
});
test('on pace for: earned + the average week of the last 8 weeks × the weeks left; to the cent, before and after tip-out', () => {
  const db = book(weekly('2026-01-05', '2026-08-02', 700, 70)); // every Monday
  const y = yearPage(db, U, {}, '2026-08-02');
  const n = weekly('2026-01-05', '2026-08-02', 1).length;
  assert.equal(y.before.earned, n * 70000); assert.equal(y.after.earned, n * 63000);
  assert.equal(y.before.avgWeek, 70000); assert.equal(y.after.avgWeek, 63000);
  assert.equal(y.before.onPace, n * 70000 + Math.round(70000 * 151 / 7)); assert.equal(y.after.onPace, n * 63000 + Math.round(63000 * 151 / 7));
  assert.deepEqual(y.before.usual, [70000, 0, 0, 0, 0, 0, 0]); assert.equal(y.ownOut, 1000);
  for (const s of [y.before, y.after]) { assert.equal(s.months.reduce((a, b) => a + b), s.earned); assert.equal(s.est.reduce((a, b) => a + b), s.onPace - s.earned, 'the months add up to On pace for'); assert.ok(s.est.slice(0, 7).every((v) => !v)); }
  assert.deepEqual(y.breakdown, { total: n * 70000, tipout: n * 7000, stillOwed: 0, walked: n * 63000, shifts: n, minutes: n * 360, hourly: 10500 });
});
test('someone new: no estimate before 4 weeks; then the weeks they have, not eight', () => {
  const db = book(weekly('2026-06-01', '2026-06-29', 350)); // five Mondays
  assert.equal(yearPage(db, U, {}, '2026-06-28').estimate.ready, false);
  const y = yearPage(db, U, {}, '2026-07-05'); // 35 days in
  assert.equal(y.estimate.ready, true); assert.equal(y.estimate.days, 35); assert.equal(y.before.avgWeek, 35000); assert.equal(y.since, '2026-06-01');
});
test('time off slows the pace; a window that crosses New Year still counts last year’s weeks', () => {
  const off = yearPage(book(weekly('2026-01-05', '2026-06-29', 800)), U, {}, '2026-08-02'); // nothing since June 29
  assert.equal(off.before.avgWeek, 4 * 80000 / 8);
  const jan = yearPage(book(weekly('2025-06-02', '2026-01-05', 500)), U, {}, '2026-01-11');
  assert.equal(jan.before.earned, 50000, 'one shift this year'); assert.equal(jan.before.avgWeek, 50000, 'eight in the window');
  assert.equal(jan.prev, 2025);
});
test('a past year has no estimate; ‹ › only go to years with shifts; someone else’s shifts never count', () => {
  const db = book([['2024-12-31', 100], ['2026-03-01', 200], ['2026-03-01', 999, 0, 'dinner', 2], ['2026-03-01', 999, 0, 'dinner', 1, 9]]);
  const now = yearPage(db, U, {}, '2026-08-02'); assert.equal(now.before.earned, 20000); assert.equal(now.prev, 2024); assert.equal(now.next, null);
  const old = yearPage(db, U, { year: '2024' }, '2026-08-02'); assert.equal(old.estimate, null); assert.equal(old.before.earned, 10000); assert.equal(old.before.onPace, 10000); assert.equal(old.next, 2026); assert.equal(old.prev, null);
  assert.equal(yearPage(db, U, { year: '1999' }, '2026-08-02').year, 2024); assert.equal(yearPage(db, U, { year: 'x' }, '2026-08-02').year, 2026);
  assert.equal(yearPage(book([]), U, {}, '2026-08-02').any, false);
});
test('days are the store’s: 11:30 pm on Dec 31 in Detroit is still this year', () => {
  assert.equal(dayOf('2027-01-01T04:30:00Z'), '2026-12-31'); assert.equal(dayOf('2027-01-01T05:30:00Z'), '2027-01-01');
});
test('best shifts and the trend: whole months only, at least three; one lucky night isn’t a best shift', () => {
  assert.deepEqual(trendOf([[0, 100], [1, 200], [2, 300]]), { from: 0, to: 2, start: 100, end: 300, per: 100 }); assert.equal(trendOf([[0, 1], [1, 2]]), null);
  const y = yearPage(book([...weekly('2026-01-02', '2026-04-24', 300), ...weekly('2026-01-04', '2026-04-26', 150).map((s) => [...s, 'lunch']), ['2026-04-01', 900]]), U, {}, '2026-04-27');
  assert.deepEqual(y.before.best.map((b) => [b.dow, b.part, b.avg]), [[4, 'dinner', 30000], [6, 'lunch', 15000]]);
  assert.equal(y.before.trend, null, 'January started on the 2nd and April isn’t over: two whole months');
});

const AVG = { tipPct: 2000, guest: 6000, outPct: 1000, outOf: 'tips' };
test('What If: one more $300 shift a week for 21 weeks is $6,300; by day; a goal; a smaller week takes away', () => {
  const usual = [0, 0, 12000, 19000, 29000, 27000, 14200];
  assert.equal(W.gainOf({ mode: 'shift', extra: 1, each: 30000 }, usual, 21), 630000); assert.equal(W.gainOf({ mode: 'shift', extra: 2, each: 25000 }, usual, 3), 150000);
  const day = { mode: 'day', days: [0, 12000, 6000, 0, 6000, 6000, 0] }; // the design's week
  assert.deepEqual(W.weekOf(usual, day.days), [0, 12000, 18000, 19000, 35000, 33000, 14200]); assert.equal(W.perWeek(day, usual, 21), 30000); assert.equal(W.gainOf(day, usual, 21), 630000);
  assert.equal(W.gainOf({ mode: 'day', days: [-5000, 0, -99999, 0, 0, 0, 0] }, usual, 2), -24000, 'a day never goes under $0');
  const goal = { mode: 'goal', goal: 500000, extra: 1 }; assert.equal(W.gainOf(goal, usual, 21), 500000); assert.equal(W.eachFor(goal, 21), 23900, '$5,000 ÷ 21, rounded up to the dollar');
  for (const p of [goal, day, { mode: 'shift', extra: 1, each: 30000 }]) assert.equal(W.gainOf(p, usual, 0), 0, 'no full week left');
});
test('what to sell: tips ÷ tip %, guests ÷ average; after tip-out grossed up, for a share of tips or of sales', () => {
  assert.deepEqual(W.sell(30000, 'before', AVG), { sales: 150000, guests: 25 });
  assert.deepEqual(W.sell(30000, 'after', AVG), { sales: 167000, guests: 28 }); // 300 ÷ 0.9 ÷ 0.2 = 1,666.67
  assert.deepEqual(W.sell(131200, 'before', AVG), { sales: 656000, guests: 110 });
  assert.deepEqual(W.sell(30000, 'after', { ...AVG, outOf: 'sales', outPct: 500 }), { sales: 200000, guests: 34 }); // 300 ÷ (20% − 5%)
  assert.equal(W.sell(30000, 'after', { ...AVG, outOf: 'sales', outPct: 2000 }), null, 'a tip-out that takes it all');
  assert.equal(W.about(4998000), '~$50,000'); assert.equal(W.about(84400), '~$840'); assert.equal(W.dollars(-30000, { sign: true }), '−$300'); assert.equal(W.dollars(30000, { sign: true }), '+$300'); assert.equal(W.pct(1250), '12.5%');
});
test('from day one: a usual week × the weeks left in the year, with no shifts logged; after tip-out; kept, then removed', () => {
  const none = yearPage(book([]), U, {}, '2026-08-02'); // nobody's shifts yet: the whole page still works
  assert.equal(none.any, false); assert.equal(none.before.earned, 0); assert.equal(none.estimate.ready, false); assert.equal(none.estimate.readyOn, null); assert.equal(none.estimate.daysLeft, 151);
  const week = { shifts: 4, each: 25000 }, g = W.guessOf(week, 43000, 'before', AVG, '2026-08-02', 151);
  assert.equal(g.avgWeek, 100000); assert.equal(g.onPace, 43000 + Math.round(100000 * 151 / 7)); assert.equal(W.about(g.onPace), '~$22,000'); // the design's year
  assert.equal(g.usual.reduce((a, b) => a + b), 100000); assert.equal(g.est.reduce((a, b) => a + b), g.onPace - 43000); assert.ok(g.est.slice(0, 7).every((v) => !v));
  assert.equal(W.guessOf(week, 0, 'before', AVG, '2026-12-08', 23).onPace, Math.round(100000 * 23 / 7), 'December: 23 days, not 4 weeks'); assert.equal(W.guessOf(week, 500, 'before', AVG, '2026-12-31', 0).onPace, 500);
  assert.equal(W.guessOf(week, 0, 'after', AVG, '2026-08-02', 151).avgWeek, 90000); assert.equal(W.guessOf(week, 0, 'after', { ...AVG, outOf: 'sales', outPct: 500 }, '2026-08-02', 151).avgWeek, 75200, '$250 − 5% of $1,250 in sales = $187.50, to the dollar');
  assert.equal(W.howWords(100000, 151, 2026), '$1,000 a week × 21.6 weeks left in 2026'); assert.equal(W.howWords(100000, 7, 2026), '$1,000 a week × 1 week left in 2026');
  const db = book([]); saveSettings(db, U, { week }); assert.deepEqual(yearPage(db, U, {}, '2026-08-02').settings.week, week); saveSettings(db, U, { basis: 'after' }); assert.deepEqual(yearPage(db, U, {}, '2026-08-02').settings.week, week); assert.equal(saveSettings(db, U, { week: null }).week, null);
  migrateTips(db); migrateTips(db); // the two new columns are added once
});
test('what’s kept: checked on the way in, removable, gone with the person', () => {
  const db = book([['2026-03-01', 200]]);
  saveSettings(db, U, { basis: 'after', plan: { mode: 'shift', extra: 2, each: 25000, x: 1 }, tipPct: 1800 });
  assert.deepEqual(yearPage(db, U, {}, '2026-08-02').settings, { basis: 'after', tipPct: 1800, guest: 6000, outPct: null, outOf: 'tips', plan: { mode: 'shift', extra: 2, each: 25000 }, week: null });
  for (const bad of [{ basis: 'x' }, { tipPct: 0 }, { guest: 1.5 }, { plan: { mode: 'shift', extra: 8, each: 1 } }, { plan: { mode: 'day', days: [1] } }, { plan: {} }, { outOf: 'x' }, { week: {} }, { week: { shifts: 0, each: 20000 } }, { week: { shifts: 15, each: 20000 } }, { week: { shifts: 4, each: 1.5 } }]) assert.throws(() => saveSettings(db, U, bad), (e) => e.status === 400, JSON.stringify(bad));
  assert.equal(saveSettings(db, U, { plan: null }).plan, null);
  dropTipsOf(db, 1); assert.equal(db.prepare('SELECT COUNT(*) n FROM tip_prefs').get().n, 0);
});
test('the demo’s year is full whatever day it is', () => {
  for (const day of ['2026-12-06', '2027-01-03', '2028-02-29', '2027-07-15']) {
    const months = new Map(); for (const [d, , , total] of regularShifts(day)) months.set(d.slice(0, 7), (months.get(d.slice(0, 7)) || 0) + total);
    const list = [...months].sort().slice(1, -1); assert.ok(list.length >= 11); assert.ok(list.every(([, v]) => v > 1500 && v < 8000), JSON.stringify(list));
  }
});

/* ------------------------------------------------------------------ over the API, and in a browser */
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bt-year-'));
let server, BASE, n = 10;
before(async () => { ({ server, base: BASE } = await startServer({ DATA_DIR: dir, OWNER_EMAIL: 'owner@year.test', SUPERADMIN_EMAIL: 'tommy@year.test', RESEND_API_KEY: '', MAIL_FROM: '' })); });
after(() => { server?.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
function person() {
  const p = { jar: '', ip: `10.44.0.${n++}` };
  p.call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(BASE + u, { method, headers: { 'Content-Type': 'application/json', 'X-BT': '1', 'X-Forwarded-For': p.ip, ...(p.jar ? { Cookie: p.jar } : {}) }, body: body && JSON.stringify(body) }); const c = r.headers.get('set-cookie'); if (c) p.jar = c.split(';')[0]; return { status: r.status, data: await r.json().catch(() => null) }; };
  return p;
}
test('privacy: signed out gets nothing; a manager’s Year is their own; nothing of anyone’s is in the export; closed in Sign In As', async () => {
  assert.equal((await person().call('/api/tips/year')).status, 401);
  const boss = person(); await boss.call('/api/demo/start', { method: 'POST', body: { role: 'manager', demo: 'mise' } });
  assert.equal((await boss.call('/api/tips/year')).data.any, false, 'Rosalind’s own, empty, with Marisol’s full year beside it');
  assert.equal((await boss.call('/api/tips/year?user=1&user_id=1')).data.any, false);
  const { needOwnTips } = await import('../server/tips.mjs');
  assert.throws(() => needOwnTips({ id: 5, name: 'Ana', role: 'staff', company_id: 1, impersonator_id: 2 }), (e) => e.status === 403);
  assert.match(fs.readFileSync(path.join(root, 'server/companydata.mjs'), 'utf8'), /t === 'tip_shifts' \|\| t === 'tip_prefs'\) continue/);
  const m = person(); await m.call('/api/demo/start', { method: 'POST', body: { role: 'employee', demo: 'mise' } });
  const y = (await m.call('/api/tips/year')).data; assert.ok(y.before.earned > 0 || y.prev); assert.equal(y.estimate.ready, true); assert.ok(y.before.best.length >= 5); assert.equal(y.settings.plan.mode, 'shift');
  assert.equal((await m.call('/api/tips/year', { method: 'PATCH', body: { basis: 'after' } })).data.basis, 'after'); assert.equal((await m.call('/api/tips/year', { method: 'PATCH', body: { basis: 'nope' } })).status, 400);
});

const CHROME = process.env.CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
const BROWSER = CHROME && fs.existsSync(path.join(root, 'dist/index.html')) ? {} : { skip: 'needs a build (npm run build) and Chrome' };
/** Off-centre words, uneven controls, anything past the screen's edge. Empty = lined up. */
const ALIGN = `(()=>{const bad=[],R=(e)=>{const r=document.createRange();r.selectNodeContents(e);return r.getBoundingClientRect()};
for(const e of document.querySelectorAll('.yr-seg button,.yr-pick,.yr .tip-chip,.yr-sheet .yr-seg button')){if(!e.offsetWidth)continue;const b=e.getBoundingClientRect();let l=1e9,r=-1e9,t=1e9,o=-1e9;for(const c of e.childNodes){if(c.nodeName==='SELECT')continue;const q=c.nodeType===3?R(e):c.getBoundingClientRect();l=Math.min(l,q.left);r=Math.max(r,q.right);t=Math.min(t,q.top);o=Math.max(o,q.bottom)}if(Math.abs((l+r)/2-(b.left+b.right)/2)>1||Math.abs((t+o)/2-(b.top+b.bottom)/2)>1)bad.push('off centre: '+e.textContent)}
for(const g of document.querySelectorAll('.yr-fields')){if(!g.offsetWidth)continue;const s=[...g.querySelectorAll('.yr-step')].map(x=>x.getBoundingClientRect());if(new Set(s.map(x=>Math.round(x.width)+'x'+Math.round(x.height))).size>1)bad.push('controls differ in size');if(innerWidth<900&&new Set(s.map(x=>Math.round(x.left))).size>1)bad.push('controls start in different places')}
for(const l of document.querySelectorAll('.yr-line,.yr-row')){if(!l.offsetWidth)continue;const k=[...l.children].map(x=>x.getBoundingClientRect());if(k.length>1&&Math.abs((k[0].top+k[0].bottom)/2-(k[1].top+k[1].bottom)/2)>1)bad.push('row not level: '+l.textContent);if(k.length>1&&k[0].right+7>k[1].left)bad.push('row touches: '+l.textContent)}
const d=[...document.querySelectorAll('.yr-day input')].map(x=>x.getBoundingClientRect());if(new Set(d.map(x=>Math.round(x.top)+':'+Math.round(x.width))).size>1)bad.push('days uneven');for(const i of document.querySelectorAll('.yr-day input,.yr-step input'))if(i.scrollWidth>i.clientWidth+1)bad.push('cut off: '+i.value);
if(document.documentElement.scrollWidth>innerWidth)bad.push('wider than the screen');return bad})()`;
test('browser: the year, the What If on one bar, Before / After Tip-Out, typing, keeping and removing it; lined up at 402 and 1440', BROWSER, async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'yr-ch-'));
  const { proc, port } = await startChrome(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', `--user-data-dir=${profile}`]);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let ws;
  try {
    const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((x) => x.type === 'page'); ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r));
    let id = 0; const pend = new Map(); ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); pend.get(m.id)?.(m); pend.delete(m.id); });
    const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    const ev = async (x) => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.result?.value;
    const until = async (x) => { for (let i = 0; i < 100; i++) { const v = await ev(x); if (v) return v; await sleep(100); } return null; };
    const click = (w) => ev(`(()=>{const b=[...document.querySelectorAll('button,a')].filter(x=>x.offsetWidth).find(x=>x.textContent.trim()===${JSON.stringify(w)});b?.click();return !!b})()`);
    const basis = (v) => ev(`(()=>{const s=[...document.querySelectorAll('.yr-pick select')].pop();Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,'${v}');s.dispatchEvent(new Event('change',{bubbles:true}));return 1})()`);
    const type = async (sel, v) => { await ev(`document.querySelector(${JSON.stringify(sel)}).focus()`); await send('Input.insertText', { text: v }); await ev('document.activeElement.blur()'); await sleep(150); };
    const lined = async (what) => assert.deepEqual(await ev(ALIGN), [], what);
    const go = async (u) => { await send('Page.navigate', { url: BASE + u }); await sleep(500); };
    await send('Page.enable'); await send('Runtime.enable'); await send('Network.setExtraHTTPHeaders', { headers: { 'X-Forwarded-For': '10.44.9.9' } });
    await send('Emulation.setFocusEmulationEnabled', { enabled: true });
    for (const demo of ['mise', 'baldwin']) {
      await send('Emulation.setDeviceMetricsOverride', { width: 402, height: 874, deviceScaleFactor: 1, mobile: true });
      await go('/demo' + (demo === 'mise' ? '/mise' : '')); assert.equal(await ev(`fetch('/api/demo/start',{method:'POST',headers:{'X-BT':'1','Content-Type':'application/json'},body:JSON.stringify({role:'employee',demo:'${demo}'})}).then(r=>{sessionStorage.setItem('bt-demo-tab','1');return r.status})`), 200);
      await go('/tips'); assert.ok(await until(`!!document.querySelector('.tip-chip')`)); assert.ok(await click('Year')); assert.ok(await until(`!!document.querySelector('.yr-hero')`), demo); await ev('document.fonts.ready.then(()=>1)'); await lined(`${demo} phone, year`);
      const full = await ev(`fetch('/api/tips/year',{headers:{'X-BT':'1'}}).then(r=>r.json()).then(y=>y.estimate.fullWeeks)`);
      if (full > 0) {
        await ev(`document.querySelector('.yr-try').click()`); assert.ok(await until(`!!document.querySelector('.yr-sheet')`)); await lined(`${demo} phone, per shift`);
        assert.match(await ev(`document.querySelector('.yr-sell').textContent`), /\$1,500 a shift/);
        await type('[aria-label="Tips each shift, before tip-out"]', '$250'); assert.match(await ev(`document.querySelector('.yr-sell').textContent`), /\$1,250 a shift/); assert.equal(await ev(`document.querySelector('.yr-new span').textContent`), W.dollars(25000 * full, { sign: true }));
        await ev(`document.querySelector('[aria-label="More: Tips each shift, before tip-out"]').click()`); assert.equal(await ev(`document.querySelector('[aria-label="Tips each shift, before tip-out"]').value`), '$260');
        await basis('after'); await sleep(200); await lined(`${demo} phone, after tip-out`); assert.match(await ev(`document.querySelector('.yr-sheet').textContent`), /Take home/); assert.ok(await ev(`!!document.querySelector('[aria-label^="Tip-out, percent"]')`));
        await basis('before'); await click('By Day'); await sleep(150); await type('.yr-day:nth-child(5) input', '999'); await lined(`${demo} phone, by day`); assert.equal(await ev(`document.querySelectorAll('.yr-day.on').length`), 1);
        assert.ok(await click('Keep This What If')); assert.ok(await until(`/day by day/.test(document.querySelector('.yr-try')?.textContent)`)); await sleep(300);
        assert.equal(await ev(`fetch('/api/tips/year',{headers:{'X-BT':'1'}}).then(r=>r.json()).then(y=>y.settings.plan.mode)`), 'day');
        await ev(`document.querySelector('.yr-try').click()`); await sleep(300); await click('Start from a goal instead'); await sleep(200); await lined(`${demo} phone, goal`); assert.ok(await click('Remove my What If')); assert.ok(await until(`/Try It/.test(document.querySelector('.yr-try')?.textContent)`));
      }
      await ev(`[...document.querySelectorAll('a.yr-row')].pop().click()`); assert.ok(await until(`!!document.querySelector('.yr-bars')`)); await lined(`${demo} phone, months`); assert.equal(await ev(`document.querySelectorAll('.yr-details table tbody tr').length`), 12, 'the graph in words');
      for (const w of ['Line', 'Best Shifts', 'Breakdown']) { await click(w); await sleep(150); await lined(`${demo} phone, ${w}`); }
      await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1024, deviceScaleFactor: 1, mobile: false });
      await go('/tips?view=year'); assert.ok(await until(`!!document.querySelector('.yr-hero')`)); await ev('document.fonts.ready.then(()=>1)'); await lined(`${demo} desktop`);
      assert.ok(await ev(`document.documentElement.scrollHeight - document.querySelector('.shell').getBoundingClientRect().height < 2`), 'nothing hidden stretches the page past the side menu');
      if (full > 0) { const was = await ev(`document.querySelector('.yr-story').textContent`); await click('Try It'); await sleep(200); assert.notEqual(await ev(`document.querySelector('.yr-story').textContent`), was); for (const w of ['By Day', 'Start from a goal instead']) { await click(w); await sleep(150); await lined(`${demo} desktop, ${w}`); } }
      await ev(`document.querySelector('[aria-label="Earlier year"]').click()`); assert.ok(await until(`/Earned in/.test(document.querySelector('.yr-hero')?.textContent)`)); assert.equal(await ev(`document.querySelectorAll('.yr-ask,.yr-bar').length`), 0, 'a past year has no estimate');
      assert.ok(await ev(`document.body.textContent.includes('A personal record, not payroll.')`));
      // someone with no shifts (the demo's manager): Tips → their year → a usual week → On pace and What If
      await send('Emulation.setDeviceMetricsOverride', { width: 402, height: 874, deviceScaleFactor: 1, mobile: true });
      assert.equal(await ev(`fetch('/api/demo/start',{method:'POST',headers:{'X-BT':'1','Content-Type':'application/json'},body:JSON.stringify({role:'manager',demo:'${demo}'})}).then(r=>r.status)`), 200);
      await go('/tips'); assert.ok(await until(`!!document.querySelector('.tip-firstyear')`)); await click('See Where Your Year Is Headed'); assert.ok(await until(`!!document.querySelector('.yr-usual')`)); await ev('document.fonts.ready.then(()=>1)'); await lined(`${demo} phone, usual week`);
      await type('[aria-label="Shifts a week"]', '5'); await type('[aria-label="Usual tips each shift, before tip-out"]', '220'); await click('See My Year');
      const left = await ev(`fetch('/api/tips/year',{headers:{'X-BT':'1'}}).then(r=>r.json()).then(y=>y.estimate.daysLeft)`);
      if (left > 0) { assert.ok(await until(`/5 shifts a week at \\$220/.test(document.querySelector('.yr-usualset')?.textContent)`)); assert.ok((await ev(`document.querySelector('.yr-hero').textContent`)).includes(W.about(Math.round(110000 * left / 7)))); assert.ok((await ev(`document.querySelector('.yr-how').textContent`)).startsWith('$1,100 a week × ')); await lined(`${demo} phone, year from a usual week`); assert.equal(await ev(`!!document.querySelector('.yr-try')`), left >= 7); }
      await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1024, deviceScaleFactor: 1, mobile: false }); await go('/tips?view=year'); assert.ok(await until(`!!document.querySelector('.yr-usualrow')`)); await lined(`${demo} desktop, usual week set`); await click('Change'); await sleep(200); assert.ok(await ev(`!!document.querySelector('.yr-usual')`)); await lined(`${demo} desktop, usual week`);
    }
  } finally { try { ws?.close(); } catch { /* gone */ } proc.kill(); await sleep(400); try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* busy */ } }
});
