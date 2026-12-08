// Tips → Year (Dec 6, Tommy approved Figma 09 · Idea Board → 55b, 1138:5223: "everything else is approved"). One story:
// Earned so far → On pace for → With your What If. The page's own numbers come from here; the What If sums are in
// src/tips/whatif.ts (the same file the screen and the tests use). Whole cents throughout.
//
// THE ESTIMATE, defined once:
//   today        the store's Detroit date (tips.mjs dayOf), like every Tips day.
//   earned       every shift logged in the year, today included.
//   window       the last 8 weeks = the 56 days ending today. Someone who started later than that: the days since their
//                first shift, that day included. Weeks off inside it count (as weeks with nothing), so time off slows the pace.
//   avgWeek      the window's tips ÷ (its days ÷ 7).
//   weeksLeft    (days after today, up to and including Dec 31) ÷ 7, as a fraction. Leap years need nothing special: it counts days.
//   onPace       earned + avgWeek × weeksLeft, rounded to the cent. (The screen shows it to the nearest $100, with "~".)
//   fullWeeks    weeksLeft rounded down. What If only counts full weeks: an extra shift a week can be worked that many times.
//   when         real shifts are used from 28 days after the first shift ever logged (readyOn). A past year has no estimate.
//   usual week   Dec 8 (Tommy couldn't find where to put his numbers in: the page hid them for 4 weeks). Until readyOn, someone can
//                type a usual week (settings.week: shifts a week × tips each, before tip-out). Same sum, × the weeks left in the
//                year (whatif.ts guessOf). Their real shifts take over on readyOn. Works with no shifts logged at all.
// Every figure comes twice: `before` tip-out (total tips) and `after` it (total − the tip-out really logged).
//
// Private like the rest of Tips (needOwnTips on every route; WHERE user_id = them; never in the export; gone at the purge).
import { now } from './db.mjs';
import { TipError, addDays, dayOf, positionsFor, totalOf, yearOwed } from './tips.mjs';

const no = (status, message) => { throw new TipError(status, message); };
const between = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
export const WINDOW = 56, READY = 28;
const dow = (iso) => (new Date(iso + 'T12:00:00Z').getUTCDay() + 6) % 7; // Monday 0 … Sunday 6

/** The estimate's calendar for a person whose first shift was `first`: what counts, what's left. */
export function calendar(today, first) {
  const end = today.slice(0, 4) + '-12-31';
  const days = Math.min(WINDOW, between(first, today) + 1);
  const daysLeft = between(today, end);
  const readyOn = addDays(first, READY);
  return { from: addDays(today, 1 - days), days, daysLeft, weeksLeft: daysLeft / 7, fullWeeks: Math.floor(daysLeft / 7), readyOn, daysToReady: Math.max(0, between(today, readyOn)) };
}
/** The month-by-month trend: a straight line through whole months. Needs three. `per` = cents a month. */
export function trendOf(points) {
  if (points.length < 3) return null;
  const n = points.length, mx = points.reduce((s, p) => s + p[0], 0) / n, my = points.reduce((s, p) => s + p[1], 0) / n;
  const per = points.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / points.reduce((s, p) => s + (p[0] - mx) ** 2, 0);
  const at = (x) => Math.round(my + per * (x - mx));
  return { from: points[0][0], to: points[n - 1][0], start: at(points[0][0]), end: at(points[n - 1][0]), per: Math.round(per) };
}
const monthOf = (iso) => +iso.slice(5, 7) - 1;

/** One side of the page (before or after tip-out). `rows` = the year's shifts, `recent` = the estimate window's, as { day, part, v }. */
export function side(rows, recent, { year, today, current, cal, first }) {
  const earned = rows.reduce((s, r) => s + r.v, 0);
  const months = Array(12).fill(0);
  for (const r of rows) months[monthOf(r.day)] += r.v;
  const est = Array(12).fill(0);
  const usual = Array(7).fill(0);
  let avgWeek = 0, onPace = earned;
  if (current) {
    const weeks = cal.days / 7;
    for (const r of recent) usual[dow(r.day)] += r.v;
    const sum = usual.reduce((s, v) => s + v, 0);
    avgWeek = Math.round(sum / weeks);
    onPace = earned + Math.round((sum / weeks) * cal.weeksLeft);
    for (let i = 0; i < 7; i++) usual[i] = Math.round(usual[i] / weeks / 100) * 100; // the usual week, in whole dollars
    // the estimate by month, by its days; the last cents go to December so the months add up to On pace for
    const perDay = cal.daysLeft ? (onPace - earned) / cal.daysLeft : 0;
    for (let d = 1; d <= cal.daysLeft; d++) est[monthOf(addDays(today, d))] += perDay;
    for (let i = 0; i < 12; i++) est[i] = Math.round(est[i]);
    est[11] += onPace - earned - est.reduce((s, v) => s + v, 0);
  }
  // whole months only: not this one, and not the one they started in (unless they started on its first day)
  const points = [];
  for (let m = 0; m < 12; m++) {
    const start = `${year}-${String(m + 1).padStart(2, '0')}-01`;
    if (start < first || (current && m >= monthOf(today))) continue;
    points.push([m, months[m]]);
  }
  const by = new Map();
  for (const r of rows) { const k = dow(r.day) + r.part; const b = by.get(k) || { dow: dow(r.day), part: r.part, n: 0, sum: 0 }; b.n++; b.sum += r.v; by.set(k, b); }
  const all = [...by.values()].map((b) => ({ dow: b.dow, part: b.part, count: b.n, avg: Math.round(b.sum / b.n) })).sort((a, b) => b.avg - a.avg || a.dow - b.dow);
  const often = all.filter((b) => b.count > 1); // one great night isn't a pattern
  return { earned, avgWeek, onPace, usual, months, est, trend: trendOf(points), best: (often.length ? often : all).slice(0, 6) };
}

export function yearPage(db, u, q = {}, today = dayOf()) {
  const bounds = db.prepare('SELECT MIN(day) a, MAX(day) z FROM tip_shifts WHERE user_id = ? AND company_id = ?').get(u.id, u.company_id);
  const thisYear = +today.slice(0, 4);
  const asked = /^\d{4}$/.test(String(q.year || '')) ? +q.year : thisYear;
  const firstYear = bounds.a ? +bounds.a.slice(0, 4) : thisYear;
  const year = Math.min(thisYear, Math.max(firstYear, asked));
  const pos = positionsFor(u);
  const base = { today, year, current: year === thisYear, any: !!bounds.a, positions: pos.list, position: pos.mine, settings: settingsOf(db, u) };
  const first = bounds.a || today; // nobody's shifts yet: as if they start today
  // ‹ › go to years with shifts (and back to this one)
  const years = [...new Set([...db.prepare('SELECT DISTINCT substr(day, 1, 4) y FROM tip_shifts WHERE user_id = ? AND company_id = ?').all(u.id, u.company_id).map((r) => +r.y), thisYear])].sort((a, b) => a - b);
  const prev = years.filter((y) => y < year).pop() ?? null, next = years.find((y) => y > year) ?? null;
  const current = base.current;
  const cal = calendar(today, first);
  const get = db.prepare('SELECT * FROM tip_shifts WHERE user_id = ? AND company_id = ? AND day BETWEEN ? AND ?');
  const rows = get.all(u.id, u.company_id, `${year}-01-01`, current ? today : `${year}-12-31`);
  const recent = current ? get.all(u.id, u.company_id, cal.from, today) : [];
  const x = { year, today, current, cal, first };
  const of = (list, f) => list.map((r) => ({ day: r.day, part: r.part, v: f(r) }));
  const before = side(of(rows, totalOf), of(recent, totalOf), x);
  const after = side(of(rows, (r) => totalOf(r) - r.tipout_cents), of(recent, (r) => totalOf(r) - r.tipout_cents), x);
  const minutes = rows.reduce((s, r) => s + (r.minutes > 0 ? r.minutes : 0), 0);
  const timed = rows.reduce((s, r) => s + (r.minutes > 0 ? totalOf(r) - r.tipout_cents : 0), 0);
  const stillOwed = yearOwed(db, u, rows.map((r) => r.id));
  const tipout = before.earned - after.earned;
  const src = recent.length ? recent : rows;
  const tips = src.reduce((s, r) => s + totalOf(r), 0), out = src.reduce((s, r) => s + r.tipout_cents, 0);
  return {
    ...base, prev, next,
    since: rows.length && bounds.a > `${year}-01-01` && bounds.a.slice(0, 4) === String(year) ? bounds.a : `${year}-01-01`,
    estimate: current ? { ready: cal.daysToReady === 0, readyOn: bounds.a ? cal.readyOn : null, daysToReady: cal.daysToReady, days: cal.days, daysLeft: cal.daysLeft, fullWeeks: cal.fullWeeks } : null,
    before, after,
    ownOut: tips > 0 ? Math.min(6000, Math.round((out / tips) * 100) * 100) : 0, // their own tip-out, whole % of tips, in hundredths of a %
    breakdown: { total: before.earned, tipout, stillOwed, walked: after.earned - stillOwed, shifts: rows.length, minutes, hourly: minutes ? Math.round((timed * 60) / minutes) : null },
  };
}

/* ------------------------------------------------------------------ what each person keeps: their view and their What If */
// tip_prefs, one row a person (tipsdb.mjs). Percents are hundredths of a percent (2000 = 20%), money is cents.
const DEFAULTS = { basis: 'before', tipPct: 2000, guest: 6000, outPct: null, outOf: 'tips', plan: null, week: null };
export function settingsOf(db, u) {
  const r = db.prepare('SELECT * FROM tip_prefs WHERE user_id = ?').get(u.id);
  if (!r) return { ...DEFAULTS };
  let plan = null; try { plan = readPlan(JSON.parse(r.plan || 'null')); } catch { plan = null; }
  return { basis: r.basis, tipPct: r.tip_pct, guest: r.guest_cents, outPct: r.out_pct, outOf: r.out_of, plan, week: r.week_shifts && r.week_each ? { shifts: r.week_shifts, each: r.week_each } : null };
}
const whole = (v, min, max, what) => { if (!Number.isInteger(v) || v < min || v > max) no(400, `${what} isn’t a number this can use.`); return v; };
/** A What If: { mode: 'shift', extra, each } · { mode: 'day', days: [Mon…Sun change in cents] } · { mode: 'goal', goal, extra } · null. */
export function readPlan(p) {
  if (p === null || p === undefined) return null;
  if (p.mode === 'shift') return { mode: 'shift', extra: whole(p.extra, 1, 7, 'Extra shifts'), each: whole(p.each, 0, 1_000_000, 'Tips each shift') };
  if (p.mode === 'goal') return { mode: 'goal', goal: whole(p.goal, 100, 50_000_000, 'The goal'), extra: whole(p.extra, 1, 7, 'Extra shifts') };
  if (p.mode === 'day' && Array.isArray(p.days) && p.days.length === 7) return { mode: 'day', days: p.days.map((d) => whole(d, -1_000_000, 1_000_000, 'A day’s tips')) };
  return no(400, 'That What If isn’t one this can keep.');
}
export function saveSettings(db, u, b) {
  const s = settingsOf(db, u);
  if (b.basis !== undefined) s.basis = b.basis === 'after' || b.basis === 'before' ? b.basis : no(400, 'Pick before or after tip-out.');
  if (b.tipPct !== undefined) s.tipPct = whole(b.tipPct, 100, 10000, 'Your average tip');
  if (b.guest !== undefined) s.guest = whole(b.guest, 100, 1_000_000, 'The average per guest');
  if (b.outPct !== undefined) s.outPct = b.outPct === null ? null : whole(b.outPct, 0, 9000, 'The tip-out');
  if (b.outOf !== undefined) s.outOf = b.outOf === 'sales' || b.outOf === 'tips' ? b.outOf : no(400, 'Pick a share of tips or of sales.');
  if (b.plan !== undefined) s.plan = readPlan(b.plan);
  if (b.week !== undefined) s.week = b.week === null ? null : { shifts: whole(b.week?.shifts, 1, 14, 'Shifts a week'), each: whole(b.week?.each, 100, 500_000, 'Tips each shift') };
  db.prepare(`INSERT INTO tip_prefs(user_id, company_id, basis, tip_pct, guest_cents, out_pct, out_of, plan, week_shifts, week_each, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET company_id = excluded.company_id, basis = excluded.basis, tip_pct = excluded.tip_pct, guest_cents = excluded.guest_cents,
      out_pct = excluded.out_pct, out_of = excluded.out_of, plan = excluded.plan, week_shifts = excluded.week_shifts, week_each = excluded.week_each, updated_at = excluded.updated_at`)
    .run(u.id, u.company_id, s.basis, s.tipPct, s.guest, s.outPct, s.outOf, s.plan ? JSON.stringify(s.plan) : null, s.week?.shifts ?? null, s.week?.each ?? null, now());
  return s;
}
