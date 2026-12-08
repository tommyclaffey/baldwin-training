// Tips → Year: the What If sums (Dec 6, Figma 55b). Plain functions, no screen: the page and test/tips-year.test.mjs use the
// same ones. Money is whole cents; percents are hundredths of a percent (2000 = 20%), like the server keeps them.
//   Dec 8: it's a salary. A week × 52 is the year, the year ÷ 12 is the month. Nothing here knows what day of the year it is.
//   before tip-out, an amount is tips earned. After tip-out, the same amount is what they keep, so the tips behind it are bigger.
//   sales       tips ÷ their average tip. Guests = sales ÷ their average per guest.
export type Basis = 'before' | 'after';
export type Plan = { mode: 'shift'; extra: number; each: number } | { mode: 'day'; days: number[] } | { mode: 'goal'; goal: number; extra: number };
export type Averages = { tipPct: number; guest: number; outPct: number; outOf: 'tips' | 'sales' };
const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);
const dollarUp = (c: number) => Math.ceil(c / 100 - 1e-9) * 100;

/** By Day: the week they typed, from their usual week plus each day's change (never under $0). */
export const weekOf = (usual: number[], days: number[]) => usual.map((u, i) => Math.max(0, u + days[i]));
export const WEEKS = 52;
export type Pay = { year: number; month: number; week: number };
/** A week's tips → the year, month and week, from whole dollars so anyone can check the sum. */
export const payOf = (week: number): Pay => { const w = Math.round(week / 100) * 100; return { year: w * WEEKS, month: Math.round((w * WEEKS) / 1200) * 100, week: w }; };
/** The same, with their What If. A goal is worth exactly the goal over the year. */
export function payWith(p: Plan, week: number, usual: number[]): Pay {
  if (p.mode === 'goal') { const year = payOf(week).year + p.goal; return { year, month: Math.round(year / 1200) * 100, week: Math.round(year / WEEKS / 100) * 100 }; }
  return payOf(Math.max(0, payOf(week).week + (p.mode === 'shift' ? p.extra * p.each : sum(weekOf(usual, p.days)) - sum(usual))));
}
/** A goal for the year → what each extra shift has to make, in whole dollars, rounded up. */
export const eachFor = (p: { goal: number; extra: number }) => dollarUp(p.goal / (WEEKS * Math.max(1, p.extra)));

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
/** $28,150 · −$2,815 · +$300 with `sign` (whole dollars). */
export function dollars(c: number, { sign = false } = {}) {
  const d = Math.round(Math.abs(c) / 100);
  return `${c < 0 && d ? '−' : sign && d ? '+' : ''}$${String(d).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
}
export const pct = (bp: number) => `${String(Math.round(bp) / 100)}%`;

/* Dec 8: the usual week someone types until they have 4 weeks of shifts. */
export type Week = { shifts: number; each: number };
/** Tips → what's kept after the tip-out. The other way round from tipsFor. */
export const keptOf = (tips: number, a: Averages) => Math.max(0, tips * (a.outOf === 'tips' ? 1 - a.outPct / 10000 : 1 - a.outPct / a.tipPct));
const NIGHTS = [5, 4, 3, 6, 2, 1, 0]; // By Day starts them on Saturday, Friday, Thursday… They can move it.
export function guessOf(week: Week, basis: Basis, a: Averages) {
  const each = Math.round((basis === 'after' ? keptOf(week.each, a) : week.each) / 100) * 100;
  const usual = Array<number>(7).fill(0);
  for (let i = 0; i < week.shifts; i++) usual[NIGHTS[i % 7]] += each;
  return { each, avgWeek: each * week.shifts, usual };
}
