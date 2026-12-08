// Tips → Year: the What If sums (Dec 6, Figma 55b). Plain functions, no screen: the page and test/tips-year.test.mjs use the
// same ones. Money is whole cents; percents are hundredths of a percent (2000 = 20%), like the server keeps them.
//   gain        what the What If adds by Dec 31: the extra each week × the full weeks left (server/tipyear.mjs fullWeeks).
//   before tip-out, an amount is tips earned. After tip-out, the same amount is what they keep, so the tips behind it are bigger.
//   sales       tips ÷ their average tip. Guests = sales ÷ their average per guest.
export type Basis = 'before' | 'after';
export type Plan = { mode: 'shift'; extra: number; each: number } | { mode: 'day'; days: number[] } | { mode: 'goal'; goal: number; extra: number };
export type Averages = { tipPct: number; guest: number; outPct: number; outOf: 'tips' | 'sales' };
const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);
const dollarUp = (c: number) => Math.ceil(c / 100 - 1e-9) * 100;

/** By Day: the week they typed, from their usual week plus each day's change (never under $0). */
export const weekOf = (usual: number[], days: number[]) => usual.map((u, i) => Math.max(0, u + days[i]));
/** The extra a What If makes in a week, in the basis it's read in. */
export function perWeek(p: Plan, usual: number[], fullWeeks: number) {
  if (p.mode === 'shift') return p.extra * p.each;
  if (p.mode === 'day') return sum(weekOf(usual, p.days)) - sum(usual);
  return fullWeeks ? p.goal / fullWeeks : 0;
}
/** What it adds by Dec 31 (a goal is worth exactly the goal). */
export const gainOf = (p: Plan, usual: number[], fullWeeks: number) => (!fullWeeks ? 0 : p.mode === 'goal' ? p.goal : perWeek(p, usual, fullWeeks) * fullWeeks);
/** A goal → what each extra shift has to make, in whole dollars, rounded up. */
export const eachFor = (p: { goal: number; extra: number }, fullWeeks: number) => (fullWeeks ? dollarUp(p.goal / (fullWeeks * p.extra)) : 0);

/** The tips behind an amount. After tip-out: grossed up for a share of tips, or of sales. Null when the tip-out takes it all. */
export function tipsFor(amount: number, basis: Basis, a: Averages) {
  if (basis === 'before') return amount;
  const left = a.outOf === 'tips' ? 1 - a.outPct / 10000 : 1 - a.outPct / a.tipPct;
  return left > 0.0001 ? amount / left : null;
}
/** What to sell for it: up to the next $5, and the guests that takes (rounded up). */
export function sell(amount: number, basis: Basis, a: Averages) {
  const tips = tipsFor(amount, basis, a);
  if (tips === null || a.tipPct <= 0) return null;
  const exact = tips / (a.tipPct / 10000);
  const sales = Math.ceil(exact / 500 - 1e-6) * 500;
  return { sales, guests: a.guest > 0 ? Math.ceil(sales / a.guest - 1e-6) : 0 };
}
/** An estimate on screen: the nearest $100 (nearest $10 under $1,000), as "~$50,000". Exact figures never get the ~. */
export const about = (c: number) => { const to = Math.abs(c) >= 100000 ? 10000 : 1000; return '~' + dollars(Math.round(c / to) * to); };
/** $28,150 · −$2,815 · +$300 with `sign` (whole dollars). */
export function dollars(c: number, { sign = false } = {}) {
  const d = Math.round(Math.abs(c) / 100);
  return `${c < 0 && d ? '−' : sign && d ? '+' : ''}$${String(d).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
}
export const pct = (bp: number) => `${String(Math.round(bp) / 100)}%`;

/* Dec 8: the year from a usual week they typed, until they have 4 weeks of shifts. The same sum as the server's:
   earned + a week × the weeks left until Dec 31 (a fraction, by days). Never "4 weeks a month". */
export type Week = { shifts: number; each: number };
/** Tips → what's kept after the tip-out. The other way round from tipsFor. */
export const keptOf = (tips: number, a: Averages) => Math.max(0, tips * (a.outOf === 'tips' ? 1 - a.outPct / 10000 : 1 - a.outPct / a.tipPct));
const NIGHTS = [5, 4, 3, 6, 2, 1, 0]; // By Day starts them on Saturday, Friday, Thursday… They can move it.
export function guessOf(week: Week, earned: number, basis: Basis, a: Averages, today: string, daysLeft: number) {
  const each = Math.round((basis === 'after' ? keptOf(week.each, a) : week.each) / 100) * 100;
  const avgWeek = each * week.shifts, more = Math.round((avgWeek * daysLeft) / 7);
  const usual = Array<number>(7).fill(0), est = Array<number>(12).fill(0);
  for (let i = 0; i < week.shifts; i++) usual[NIGHTS[i % 7]] += each;
  const t = Date.parse(today + 'T12:00:00Z');
  for (let d = 1; d <= daysLeft; d++) est[new Date(t + d * 864e5).getUTCMonth()] += more / daysLeft;
  for (let i = 0; i < 12; i++) est[i] = Math.round(est[i]);
  est[11] += more - sum(est); // the last cents go to December, so the months add up
  return { each, avgWeek, onPace: earned + more, usual, est };
}
/** "$1,000 a week × 21.6 weeks left in 2026": where On pace for comes from. */
export const howWords = (avgWeek: number, daysLeft: number, year: number) => { const n = Math.round((daysLeft / 7) * 10) / 10; return `${dollars(avgWeek)} a week × ${n} ${n === 1 ? 'week' : 'weeks'} left in ${year}`; };
