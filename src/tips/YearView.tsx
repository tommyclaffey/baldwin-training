// Tips → Year (Dec 6; Tommy approved Figma 09 · Idea Board → 55b, 1138:5223). One story, three steps:
//   1 Your year   Earned so far → On pace for → With your What If, on one bar (desktop 1138:5227, phone 1138:5765, 1138:5911)
//   2 What If     only moves the end of that bar. Per Shift or By Day, or from a goal (1138:6062, 1140:5314, 1142:5480)
//   Dec 8 (55c, 1153:5351): no 4-week wait. Someone new types a usual week on the page and gets the same year and What If from
//   it; their real shifts take over after 4 weeks. Works before the first shift is logged.
//   3 Details     Months, Best Shifts, Breakdown, one at a time (on a phone behind a tap, 1138:6232)
// The numbers: server/tipyear.mjs (the estimate, defined there once) and whatif.ts (the What If sums). Before / After Tip-Out
// switches every one of them. Inputs are a grid (labels left, one size of control right), never a sentence.
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { Toast, useLoad } from '../prep/ui';
import { FOOTNOTE, hoursOf, money, monthDay, partWord } from './data';
import { DemoData, ErrorBox, Ico, Loading, PrivacyPill, Sheet, useWide } from './ui';
import { about, dollars, eachFor, gainOf, guessOf, howWords, pct, perWeek, sell, weekOf, type Averages, type Basis, type Plan, type Week } from './whatif';
import { closedError, Closed, Crumbs, LogShift, Title } from './TipsPage';

type Side = { earned: number; avgWeek: number; onPace: number; usual: number[]; months: number[]; est: number[]; trend: { from: number; to: number; start: number; end: number; per: number } | null; best: { dow: number; part: 'lunch' | 'dinner'; count: number; avg: number }[] };
type Settings = { basis: Basis; tipPct: number; guest: number; outPct: number | null; outOf: 'tips' | 'sales'; plan: Plan | null; week: Week | null };
type YearData = {
  today: string; year: number; current: boolean; prev: number | null; next: number | null; any: boolean; positions: string[]; position: string; settings: Settings;
  since: string; estimate: { ready: boolean; readyOn: string | null; daysToReady: number; days: number; daysLeft: number; fullWeeks: number } | null;
  before: Side; after: Side; ownOut: number; breakdown: { total: number; tipout: number; stillOwed: number; walked: number; shifts: number; minutes: number; hourly: number | null };
};
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const k = (c: number) => `$${(Math.round(c / 10000) / 10).toFixed(1)}k`;
const s1 = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

export function YearHome({ toggles }: { toggles: ReactNode }) {
  const [sp, setSp] = useSearchParams();
  const year = sp.get('year') || '';
  const { data, error, load, setData } = useLoad<YearData>(`/api/tips/year${year ? '?year=' + year : ''}`);
  const wide = useWide();
  const [sheet, setSheet] = useState<'log' | 'whatif' | null>(null);
  const [toast, setToast] = useState('');
  const [saveError, setSaveError] = useState('');
  const [draft, setDraft] = useState<Plan | null>(null); // desktop: the fields before Try It
  const saving = useRef<{ t: number; body: Partial<Settings> } | null>(null);
  const details = !wide && sp.get('details') === '1';
  useLayoutEffect(() => { window.scrollTo(0, 0); }, [details]);
  const [editWeek, setEditWeek] = useState(false); // the usual week, opened again with Change
  const flush = () => { const s = saving.current; if (!s) return Promise.resolve(); clearTimeout(s.t); saving.current = null; return api('/api/tips/year', { method: 'PATCH', body: s.body }).then(() => setSaveError('')).catch((e) => setSaveError((e as Error).message)); };
  useEffect(() => () => { void flush(); }, []); // leaving the page keeps the last change
  if (error) return closedError(error) ? <Closed error={error} /> : <div className="tip"><ErrorBox error={error} retry={() => void load()} /></div>;
  if (!data) return <div className="tip"><Loading /></div>;

  const set = data.settings, basis = set.basis;
  /** A change shows at once and saves a moment later (one request for a run of taps). */
  const save = (body: Partial<Settings>) => {
    setData({ ...data, settings: { ...set, ...body } });
    const was = saving.current; if (was) clearTimeout(was.t);
    saving.current = { body: { ...was?.body, ...body }, t: window.setTimeout(() => void flush(), 500) };
  };
  const avg: Averages = { tipPct: set.tipPct, guest: set.guest, outPct: set.outPct ?? data.ownOut, outOf: set.outOf };
  const e = data.estimate, full = e?.fullWeeks ?? 0;
  const guess = e && !e.ready && set.week ? guessOf(set.week, data[basis].earned, basis, avg, data.today, e.daysLeft) : null; // their usual week, until their real shifts can do it
  const side: Side = guess ? { ...data[basis], ...guess } : data[basis];
  const ready = !!e?.ready || !!guess, planning = ready && full > 0;
  const plan = planning ? set.plan : null;
  const gain = plan ? Math.max(-(side.onPace - side.earned), gainOf(plan, side.usual, full)) : 0;
  const start: Plan = { mode: 'shift', extra: 1, each: Math.max(5000, Math.round((guess ? guess.each : side.earned / Math.max(1, data.breakdown.shifts)) / 1000) * 1000) };
  const go = (q: Record<string, string>) => void flush().then(() => setSp(new URLSearchParams({ view: 'year', ...q }), { replace: true }));
  const steps = (label?: ReactNode) => (
    <div className="tip-steps">
      <button type="button" className="tip-round" aria-label="Earlier year" disabled={!data.prev} onClick={() => go({ year: String(data.prev) })}>{Ico.left}</button>
      {label}
      <button type="button" className="tip-round" aria-label="Later year" disabled={!data.next} onClick={() => go(data.next ? { year: String(data.next) } : {})}>{Ico.right}</button>
    </div>
  );
  const basisPick = <BasisPick value={basis} onChange={(v) => save({ basis: v })} />;
  const hero = <Hero data={data} side={side} gain={gain} plan={plan} wide={wide} pick={basisPick} ready={ready} guess={!!guess} />;
  const det = (data.any || ready) && <Details data={data} side={side} gain={gain} plan={!!plan} wide={wide} ready={ready} />;
  const shifts = data.breakdown.shifts;
  const takeover = e?.readyOn ? `Your real shifts take over ${monthDay(e.readyOn)}` : 'Your real shifts take over after 4 weeks';
  const weekWords = set.week && `${s1(set.week.shifts, 'shift')} a week at ${dollars(set.week.each)}`;
  const asking = !!e && !e.ready && e.daysLeft > 0 && (!guess || editWeek);
  const week = asking ? <UsualWeek start={set.week || { shifts: 4, each: shifts ? Math.min(500000, Math.max(1000, Math.round(data.before.earned / shifts / 1000) * 1000)) : 20000 }} daysLeft={e.daysLeft} onDone={(w) => { save({ week: w }); void flush(); setEditWeek(false); }} />
    : guess && (wide ? <section className="tip-card yr-card yr-usualrow"><div><b>{weekWords}</b><small>{takeover}</small></div><button type="button" className="yr-link" onClick={() => setEditWeek(true)}>Change</button></section>
      : <button type="button" className="tip-card yr-row yr-usualset" onClick={() => setEditWeek(true)}><span><b>{weekWords}</b><small>{takeover}</small></span><span className="yr-go">Change{Ico.chev}</span></button>);
  const wi = { usual: side.usual, full, basis, avg, onAvg: save, daysLeft: e?.daysLeft ?? 0 };
  const logBtn = <button type="button" className={'tip-btn primary' + (wide ? '' : ' wide')} onClick={() => setSheet('log')}>{Ico.plus}Log a Shift</button>;
  const extra = <>
    {sheet === 'log' && <LogShift data={data} onClose={() => setSheet(null)} onDone={(m) => { setSheet(null); setToast(m); void flush().then(load); }} />}
    {sheet === 'whatif' && <WhatIfSheet {...wi} side={side} saved={set.plan} start={start} pick={basisPick} onClose={() => setSheet(null)}
      onKeep={(p) => { save({ plan: p }); void flush(); setSheet(null); setToast(p ? 'What If kept.' : 'What If removed.'); }} />}
    {toast && <Toast text={toast} onDone={() => setToast('')} />}
    {saveError && <p className="tip-err yr-err" role="alert">{saveError} Your last change wasn’t saved.</p>}
  </>;

  if (wide) return (
    <div className="tip yr">
      <Crumbs parts={[['Private'], ['Tips']]} />
      <div className="tip-titlerow">
        <div><Title>Tips</Title><p className="tip-subline">Tips outside your paycheck. Only you can see this page.</p></div>
        <div className="tip-tools"><DemoData /><Link to="/tips/owed" className="tip-btn">Owed to You</Link>{logBtn}</div>
      </div>
      <div className="tip-controls">{toggles}{steps(<span className="tip-range">{data.year}</span>)}</div>
      {hero}
      {week}
      {planning && <section className="tip-card yr-card yr-ask" aria-labelledby="yr-whatif">
        <WhatIf {...wi} wide plan={set.plan || draft || start} onPlan={(p) => (set.plan ? save({ plan: p }) : setDraft(p))}
          actions={set.plan ? <button type="button" className="yr-link" onClick={() => { setDraft(set.plan); save({ plan: null }); }}>Remove</button>
            : <button type="button" className="tip-btn primary" onClick={() => save({ plan: draft || start })}>Try It</button>} />
      </section>}
      {det}
      <p className="tip-foot">{FOOTNOTE}</p>
      {extra}
    </div>
  );

  if (details) return (
    <div className="tip yr">
      <Link to={`/tips?view=year${year ? '&year=' + year : ''}`} className="tip-back">{Ico.left}Your Year</Link>
      <div className="yr-dettitle"><Title>Details</Title>{basisPick}</div>
      {det}
      <p className="tip-foot">{FOOTNOTE}</p>
      {extra}
    </div>
  );
  return (
    <div className="tip yr">
      <Crumbs parts={[['Private'], ['Tips']]} />
      <div className="tip-titlerow"><Title>Tips</Title><span className="tip-pills"><PrivacyPill /></span></div>
      <div className="tip-controls">{toggles}{steps()}</div>
      {hero}
      {week}
      {planning && !asking && (
        <button type="button" className="tip-card yr-row yr-try" onClick={() => setSheet('whatif')}>
          <span><b className="yr-what">What if?</b><small>{plan ? planWords(plan, basis, side.usual) : 'See what one more shift a week adds'}</small></span>
          <span className="yr-go">{plan ? 'Change' : 'Try It'}{Ico.chev}</span>
        </button>
      )}
      {(data.any || ready) && <Link to={`/tips?view=year${year ? '&year=' + year : ''}&details=1`} className="tip-card yr-row"><b>Details</b><span className="yr-sub">Months, best shifts, breakdown{Ico.chev}</span></Link>}
      <p className="tip-foot">{FOOTNOTE}</p>
      <div className="tip-dock">{logBtn}</div>
      {extra}
    </div>
  );
}

/** "1 more shift a week at $300", and after tip-out "1 more shift a week, $300 to keep". */
function planWords(p: Plan, basis: Basis, usual: number[]) {
  if (p.mode === 'shift') return `${p.extra} more ${p.extra === 1 ? 'shift' : 'shifts'} a week${basis === 'after' ? `, ${dollars(p.each)} to keep` : ` at ${dollars(p.each)}`}`;
  if (p.mode === 'goal') return `${dollars(p.goal)} more by Dec 31`;
  const d = perWeek(p, usual, 1); return `Your week, day by day: ${dollars(d, { sign: true })}`;
}
/** Before / After Tip-Out: the phone's own picker, drawn as a pill. Switches every number in the Year view. */
function BasisPick({ value, onChange }: { value: Basis; onChange: (v: Basis) => void }) {
  return <Pick className="yr-pick" label="Show tips" value={value} onChange={(v) => onChange(v as Basis)} options={[['before', 'Before Tip-Out'], ['after', 'After Tip-Out']]} />;
}
/** The phone's own list over words we draw, so the words sit even in their pill whichever one is picked. */
function Pick({ className, label, value, options, onChange }: { className: string; label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return <span className={className}><span className="yr-t" aria-hidden="true">{options.find((o) => o[0] === value)?.[1]}</span><svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="m1.5 3.25 3.5 3.5 3.5-3.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
    <select aria-label={label} value={value} onChange={(ev) => onChange(ev.target.value)}>{options.map(([v, w]) => <option key={v} value={v}>{w}</option>)}</select></span>;
}
const Dot = ({ is }: { is: 'now' | 'est' | 'if' }) => <i className={'yr-dot ' + is} aria-hidden="true" />;

/* ------------------------------------------------------------------ 1 · your year */
/** The one bar: earned, on pace, What If. A What If that makes less takes its share off the end of On pace. */
function Bar({ earned, onPace, gain, room }: { earned: number; onPace: number; gain: number; room?: boolean }) {
  const rest = Math.max(0, onPace - earned), more = Math.max(0, gain), less = Math.max(0, -gain);
  const parts: [string, number][] = [['now', earned], ['est', rest - less], [less ? 'if less' : 'if', more + less]];
  if (room && !more && !less) parts[2] = ['room', onPace * .1];
  return <div className="yr-bar" aria-hidden="true">{parts.filter((p) => p[1] > 0).map(([c, v]) => <i key={c} className={c} style={{ flexGrow: v }} />)}</div>;
}
/** Someone new: the week they usually work. A grid like the What If's (Figma 1153:5355). */
function UsualWeek({ start, daysLeft, onDone }: { start: Week; daysLeft: number; onDone: (w: Week) => void }) {
  const [w, setW] = useState(start);
  const n = Math.round((daysLeft / 7) * 10) / 10;
  return (
    <section className="tip-card yr-card yr-usual" aria-labelledby="yr-usual">
      <div><h2 id="yr-usual" className="yr-what">Your usual week</h2><p className="yr-note">Put in your numbers. We multiply them by the {n} {n === 1 ? 'week' : 'weeks'} left this year.</p></div>
      <div className="yr-fields">
        <Field name="Shifts" sub="a week"><Stepper label="Shifts a week" value={w.shifts} onChange={(v) => setW({ ...w, shifts: v })} step={1} min={1} max={14} show={String} read={readInt} /></Field>
        <Field name="Tips each shift" sub="before tip-out"><Stepper label="Usual tips each shift, before tip-out" value={w.each} onChange={(v) => setW({ ...w, each: v })} step={1000} min={1000} max={500000} show={dollars} read={readMoney} /></Field>
      </div>
      <button type="button" className="tip-btn yr-see" onClick={() => onDone(w)}><span className="yr-t">See My Year</span></button>
    </section>
  );
}
function Hero({ data, side, gain, plan, wide, pick, ready, guess }: { data: YearData; side: Side; gain: number; plan: Plan | null; wide: boolean; pick: ReactNode; ready: boolean; guess: boolean }) {
  const e = data.estimate && { ...data.estimate, ready };
  const how = e && e.daysLeft > 0 ? howWords(side.avgWeek, e.daysLeft, data.year) : '';
  const from = data.since.slice(5) === '01-01' ? 'Jan 1' : monthDay(data.since);
  const to = data.current ? monthDay(data.today) : 'Dec 31';
  const title = data.current ? 'Earned so far' : `Earned in ${data.year}`;
  const note = guess ? 'From your usual week. Busy and slow seasons will move it.' : `Estimates use ${(e?.days ?? 56) < 56 ? 'your weeks so far' : 'your last 8 weeks'}. Busy and slow seasons will move them.`;
  if (wide) return (
    <section className="tip-card yr-card yr-hero" aria-label="Your year">
      <div className="yr-head"><h2>{`Your ${data.year} tips`}</h2>{pick}{e?.ready && <p className="yr-note">{note}</p>}</div>
      <div className="yr-story">
        <div><p><Dot is="now" />{title}</p><b className="tip-money">{dollars(side.earned)}</b><small>{from} to {to}</small></div>
        {e?.ready && <div><p><Dot is="est" />On pace for</p><b className="tip-money">{about(side.onPace)}</b><small>by Dec 31{how && <><br />{how}</>}</small></div>}
        {e?.ready && e.fullWeeks > 0 && <div className={plan ? 'if' : 'off'}><p><Dot is="if" />With your What If</p>{plan ? <><b className="tip-money">{about(side.onPace + gain)}</b><small>by Dec 31, that’s {dollars(Math.abs(gain))} {gain < 0 ? 'less' : 'more'}</small></> : <small>Try one below. It only changes this number.</small>}</div>}
      </div>
      {e?.ready && <Bar earned={side.earned} onPace={side.onPace} gain={gain} />}
    </section>
  );
  return (
    <section className="tip-card yr-card yr-hero" aria-label="Your year">
      <div className="yr-line"><p><Dot is="now" />{title}</p>{pick}</div>
      <b className="tip-money yr-big">{dollars(side.earned)}</b>
      {e?.ready ? <>
        <Bar earned={side.earned} onPace={side.onPace} gain={gain} room={e.fullWeeks > 0} />
        <div className="yr-line"><p><Dot is="est" />On pace for by Dec 31</p><b className="tip-money">{about(side.onPace)}</b></div>
        {how && <small className="yr-how">{how}</small>}
        {plan && <div className="yr-line if"><p><Dot is="if" />With your What If</p><b className="tip-money">{about(side.onPace + gain)}</b></div>}
      </> : <small className="yr-note">{from} to {to}</small>}
    </section>
  );
}

/* ------------------------------------------------------------------ 2 · What If */
type Ask = { usual: number[]; full: number; basis: Basis; avg: Averages; onAvg: (s: Partial<Settings>) => void; daysLeft: number };
/** − value +, and the value can be typed. One size everywhere (164 × 44). */
function Stepper({ label, value, onChange, step, min, max, show, read }: { label: string; value: number; onChange: (v: number) => void; step: number; min: number; max: number; show: (v: number) => string; read: (s: string) => number | null }) {
  const [text, setText] = useState<string | null>(null);
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  const move = (d: number) => { setText(null); onChange(clamp(d > 0 ? Math.floor(value / step) * step + step : Math.ceil(value / step) * step - step)); };
  const done = () => { if (text !== null) { const v = read(text); if (v !== null) onChange(clamp(v)); setText(null); } };
  return (
    <div className="yr-step">
      <button type="button" aria-label={`Less: ${label}`} disabled={value <= min} onClick={() => move(-1)}><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 9h12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg></button>
      <input type="text" inputMode="decimal" autoComplete="off" aria-label={label} value={text ?? show(value)} onFocus={(ev) => ev.target.select()} onChange={(ev) => setText(ev.target.value)} onBlur={done}
        onKeyDown={(ev) => { if (ev.key === 'Enter') { ev.preventDefault(); done(); } else if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') { ev.preventDefault(); move(ev.key === 'ArrowUp' ? 1 : -1); } }} />
      <button type="button" aria-label={`More: ${label}`} disabled={value >= max} onClick={() => move(1)}><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 9h12M9 3v12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg></button>
    </div>
  );
}
const num = (s: string) => { const m = s.replace(/[$,%\s]/g, ''); return /^(\d+(\.\d*)?|\.\d+)$/.test(m) ? Number(m) : null; };
const readMoney = (s: string) => { const n = num(s); return n === null ? null : Math.round(n) * 100; };
const readPct = (s: string) => { const n = num(s); return n === null ? null : Math.round(n * 100); };
const readInt = (s: string) => { const n = num(s); return n === null ? null : Math.round(n); };
const Field = ({ name, sub, children }: { name: string; sub: ReactNode; children: ReactNode }) => <div className="yr-field"><div><b>{name}</b><small>{sub}</small></div>{children}</div>;
function Seg<T extends string>({ label, value, options, onChange }: { label: string; value: T | null; options: [T, string][]; onChange: (v: T) => void }) {
  return <div className="yr-seg" role="group" aria-label={label}>{options.map(([v, w]) => <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}><span className="yr-t">{w}</span></button>)}</div>;
}
/** The What If card's inside, the same on desktop and in the phone's sheet (`result` goes between the fields and the sales on a phone). */
function WhatIf({ usual, full, basis, avg, onAvg, plan, onPlan, wide, actions, result }: Ask & { plan: Plan; onPlan: (p: Plan) => void; wide?: boolean; actions?: ReactNode; result?: ReactNode }) {
  const [edit, setEdit] = useState(false);
  const last = useRef<Partial<Record<Plan['mode'], Plan>>>({});
  useEffect(() => { last.current[plan.mode] = plan; });
  const after = basis === 'after';
  const extra = 'extra' in plan ? plan.extra : 1;
  const mode = (m: Plan['mode']) => {
    if (m === plan.mode) return;
    const each = plan.mode === 'goal' ? eachFor(plan, full) : 30000;
    onPlan(last.current[m] || (m === 'day' ? { mode: 'day', days: Array(7).fill(0) } : m === 'goal' ? { mode: 'goal', goal: Math.min(500000, Math.max(50000, Math.round((full * extra * 30000) / 50000) * 50000)), extra } : { mode: 'shift', extra, each }));
  };
  const week = plan.mode === 'day' ? weekOf(usual, plan.days) : [];
  const total = week.reduce((s, v) => s + v, 0), diff = plan.mode === 'day' ? perWeek(plan, usual, full) : 0;
  const each = plan.mode === 'shift' ? plan.each : plan.mode === 'goal' ? eachFor(plan, full) : total;
  const s = sell(each, basis, avg);
  const per = plan.mode === 'day' ? 'a week' : 'a shift';
  const outField = after && (
    <Field name="Tip-out" sub={<Pick className="yr-of" label="Tip-out is a share of" value={avg.outOf} options={[['tips', 'of your tips'], ['sales', 'of your sales']]} onChange={(v) => onAvg(v === 'sales' ? { outOf: 'sales', outPct: Math.round((avg.outPct * avg.tipPct) / 10000 / 50) * 50 } : { outOf: 'tips', outPct: null })} />}>
      <Stepper label={`Tip-out, percent of your ${avg.outOf}`} value={avg.outPct} onChange={(v) => onAvg({ outPct: v })} step={avg.outOf === 'sales' ? 50 : 100} min={0} max={6000} show={pct} read={readPct} />
    </Field>
  );
  const head = <h2 id="yr-whatif" className="yr-what">What if?</h2>;
  const seg = <Seg label="How to fill it in" value={plan.mode === 'goal' ? null : plan.mode} options={[['shift', 'Per Shift'], ['day', 'By Day']]} onChange={mode} />;
  const goal = <button type="button" className="yr-link" onClick={() => mode(plan.mode === 'goal' ? 'shift' : 'goal')}>{plan.mode === 'goal' ? 'Back to shifts' : 'Start from a goal instead'}</button>;
  const extraField = <Field name="Extra shifts" sub="a week"><Stepper label="Extra shifts a week" value={extra} onChange={(v) => onPlan({ ...plan, extra: v } as Plan)} step={1} min={1} max={7} show={String} read={readInt} /></Field>;
  const fields = plan.mode === 'day' ? (
    <div className="yr-byday">
      <p className="yr-note">Your usual week is filled in. Change any day.</p>
      <div className="yr-days">{DAY.map((d, i) => <DayBox key={d} day={DAYS[i]} short={d} value={week[i]} changed={week[i] !== usual[i]} onChange={(v) => onPlan({ mode: 'day', days: plan.days.map((x, j) => (j === i ? v - usual[i] : x)) })} />)}
        <div className="yr-adds"><span>{wide ? 'Adds up to' : 'Your week adds up to'}</span><span aria-live="polite"><b className="tip-money">{dollars(total)}</b>{diff !== 0 && <b className="tip-money if">{dollars(diff, { sign: true })}</b>}</span></div></div>
      {outField && <div className="yr-fields">{outField}</div>}
    </div>
  ) : (
    <div className="yr-fields">
      {plan.mode === 'goal' && <Field name="I want" sub={after ? 'more to keep by Dec 31' : 'more by Dec 31'}><Stepper label="How much more by December 31" value={plan.goal} onChange={(v) => onPlan({ ...plan, goal: v })} step={50000} min={10000} max={10000000} show={dollars} read={readMoney} /></Field>}
      {extraField}
      {plan.mode === 'shift' && <Field name={after ? 'Take home' : 'Tips each shift'} sub={after ? 'each shift' : 'before tip-out'}><Stepper label={after ? 'Take home each shift' : 'Tips each shift, before tip-out'} value={plan.each} onChange={(v) => onPlan({ ...plan, each: v })} step={1000} min={0} max={500000} show={dollars} read={readMoney} /></Field>}
      {outField}
    </div>
  );
  const sales = (
    <div className={'yr-sell' + (wide ? '' : ' tip-card')}>
      {plan.mode === 'goal'
        ? <p>That’s <b>{dollars(each)}</b> {after ? 'to keep ' : ''}each shift. Sell about</p>
        : <p>To {after ? 'take home' : 'make'} {dollars(each)}{plan.mode === 'day' ? ' a week' : ''}, sell about</p>}
      {s ? <b className="tip-money" aria-live="polite">{dollars(s.sales)} {per}</b> : <b className="yr-no">That tip-out takes all of it</b>}
      <p>{s ? `${s1(s.guests, 'guest')} at ${dollars(avg.guest)}, ${pct(avg.tipPct)} tips` : 'Lower the tip-out, or raise your average tip.'} <button type="button" className="yr-link" aria-expanded={edit} onClick={() => setEdit(!edit)}>{edit ? 'Done' : 'Change'}</button></p>
      {edit && <div className="yr-fields">
        <Field name="Average tip" sub="of the check"><Stepper label="Average tip, percent of the check" value={avg.tipPct} onChange={(v) => onAvg({ tipPct: v })} step={100} min={100} max={6000} show={pct} read={readPct} /></Field>
        <Field name="Each guest" sub="spends about"><Stepper label="Average each guest spends" value={avg.guest} onChange={(v) => onAvg({ guest: v })} step={500} min={500} max={100000} show={dollars} read={readMoney} /></Field>
      </div>}
    </div>
  );
  if (wide) return <><div className="yr-left"><div className="yr-asktop">{head}{seg}{goal}<span className="yr-acts">{actions}</span></div>{fields}</div>{sales}</>;
  return <>{seg}<div className="tip-card yr-card">{fields}</div>{result}{sales}{goal}</>;
}
function DayBox({ day, short, value, changed, onChange }: { day: string; short: string; value: number; changed: boolean; onChange: (v: number) => void }) {
  const id = useId();
  const [text, setText] = useState<string | null>(null);
  const done = () => { if (text !== null) { const v = text.trim() === '' ? 0 : readMoney(text); if (v !== null) onChange(Math.min(500000, v)); setText(null); } };
  return <div className={'yr-day' + (changed ? ' on' : '')}><label htmlFor={id} aria-label={`${day} tips${changed ? ', changed' : ''}`}>{short}</label><input id={id} type="text" inputMode="numeric" autoComplete="off" value={text ?? dollars(value)} onFocus={(ev) => ev.target.select()}
    onChange={(ev) => setText(ev.target.value)} onBlur={done} onKeyDown={(ev) => { if (ev.key === 'Enter') { ev.preventDefault(); done(); } }} /></div>;
}
/** The phone's What If (1138:6062, 1140:5314, 1142:5480): the year changes as they pick; Keep This What If saves it. */
function WhatIfSheet({ side, saved, start, pick, onClose, onKeep, ...ask }: Ask & { side: Side; saved: Plan | null; start: Plan; pick: ReactNode; onClose: () => void; onKeep: (p: Plan | null) => void }) {
  const [plan, setPlan] = useState<Plan>(saved || start);
  const gain = Math.max(-(side.onPace - side.earned), gainOf(plan, side.usual, ask.full));
  const result = (
    <div className="tip-card yr-card yr-result">
      <div className="yr-line"><p>Your year goes to</p>{pick}</div>
      <p className="yr-new" aria-live="polite"><b className="tip-money">{about(side.onPace + gain)}</b><span className="tip-money">{dollars(gain, { sign: true })}</span></p>
      <Bar earned={side.earned} onPace={side.onPace} gain={gain} />
      <div className="yr-line"><p><Dot is="now" />Earned so far</p><b className="tip-money">{dollars(side.earned)}</b></div>
      <div className="yr-line"><p><Dot is="est" />On pace for by Dec 31</p><b className="tip-money">{about(side.onPace)}</b></div>
    </div>
  );
  return (
    <Sheet kind="panel" title="What if?" onClose={onClose} foot={<button type="button" className="tip-btn primary wide" onClick={() => onKeep(plan)}>Keep This What If</button>}>
      <div className="yr yr-sheet"><WhatIf {...ask} plan={plan} onPlan={setPlan} result={result} />{saved && <button type="button" className="yr-link" onClick={() => onKeep(null)}>Remove my What If</button>}</div>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ 3 · details */
function Details({ data, side, gain, plan, wide, ready }: { data: YearData; side: Side; gain: number; plan: boolean; wide: boolean; ready: boolean }) {
  const [tab, setTab] = useState<'months' | 'best' | 'sums'>('months');
  const [graph, setGraph] = useState<'bars' | 'line'>('bars');
  const est = ready && (data.estimate?.daysLeft ?? 0) > 0;
  const b = data.breakdown, after = data.settings.basis === 'after';
  return (
    <section className="tip-card yr-card yr-details" aria-label="Details">
      <div className="yr-tabs">
        <Seg label="Details" value={tab} onChange={setTab} options={[['months', 'Months'], ['best', 'Best Shifts'], ['sums', 'Breakdown']]} />
        {tab === 'months' && <Seg label="Graph" value={graph} onChange={setGraph} options={[['bars', 'Bars'], ['line', 'Line']]} />}
      </div>
      {tab === 'months' && <>
        {graph === 'bars' ? <Bars side={side} est={est} today={data.current ? +data.today.slice(5, 7) - 1 : -1} wide={wide} /> : <Line side={side} est={est} gain={plan && est ? gain : 0} today={data.current ? data.today : `${data.year}-12-31`} year={data.year} wide={wide} />}
        <MonthTable side={side} est={est} year={data.year} />
        <p className="yr-note">{graph === 'bars' ? trendWords(side) : `Your running total for ${data.year}.${plan && est && gain ? ' The dotted line adds your What If.' : ''}`}</p>
      </>}
      {tab === 'best' && (side.best.length ? <>
        <p className="yr-note">{`Average ${after ? 'kept after tip-out' : 'total tips'} per shift in ${data.year}`}</p>
        <ul className="yr-best">{side.best.map((x) => <li key={x.dow + x.part}><b>{DAY[x.dow]} · {partWord(x.part)}</b><small>{s1(x.count, 'shift')}</small><b className="tip-money">{dollars(x.avg)}</b><i aria-hidden="true"><i style={{ width: `${Math.max(2, (x.avg / side.best[0].avg) * 100)}%` }} /></i></li>)}</ul>
      </> : <p className="yr-note">No shifts in {data.year} yet.</p>)}
      {tab === 'sums' && <dl className="yr-sums">
        <div><dt>Total tips</dt><dd className="tip-money">{money(b.total)}</dd></div>
        <div><dt>Tip-out</dt><dd className="tip-money">{money(-b.tipout)}</dd></div>
        <div><dt>Still owed</dt><dd className="tip-money">{money(b.stillOwed)}</dd></div>
        <div className="sum"><dt>Walked with</dt><dd className="tip-money">{money(b.walked)}</dd></div>
        <div><dt>Shifts</dt><dd className="tip-money">{b.shifts}</dd></div>
        {b.hourly !== null && <><div><dt>Hours</dt><dd className="tip-money">{hoursOf(b.minutes).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}</dd></div><div><dt>Hourly, after tip-out</dt><dd className="tip-money">{money(b.hourly)} / h</dd></div></>}
      </dl>}
    </section>
  );
}
function trendWords(side: Side) {
  const t = side.trend, top = Math.max(...side.months);
  const best = top > 0 ? `Best month: ${MONTHS[side.months.indexOf(top)]}, ${dollars(top)}.` : '';
  if (!t) return best || 'Months fill in as you log shifts.';
  const per = Math.round(t.per / 1000) * 1000;
  return `Trend: ${Math.abs(per) < 2000 ? 'about level' : `${per > 0 ? 'up' : 'down'} about ${dollars(Math.abs(per))} a month`} since ${MONTHS[t.from]}. ${best}`;
}
function Bars({ side, est, today, wide }: { side: Side; est: boolean; today: number; wide: boolean }) {
  const H = wide ? 150 : 170;
  const tot = side.months.map((m, i) => m + (est ? side.est[i] : 0));
  const t = side.trend, max = Math.max(1, ...tot, t?.start ?? 0, t?.end ?? 0);
  return (
    <div className="yr-graph" aria-hidden="true">
      <div className="yr-bars" style={{ height: H }}>
        {tot.map((v, i) => <span key={i}>{est && side.est[i] > 0 && <i className="est" style={{ height: (side.est[i] / max) * H }} />}{side.months[i] > 0 && <i className="now" style={{ height: (side.months[i] / max) * H }} />}</span>)}
        {t && <svg viewBox="0 0 100 100" preserveAspectRatio="none">{['halo', 'ink'].map((c) => <line key={c} className={c} x1={((t.from + .5) / 12) * 100} x2={((t.to + .5) / 12) * 100} y1={100 - (Math.max(0, t.start) / max) * 100} y2={100 - (Math.max(0, t.end) / max) * 100} vectorEffect="non-scaling-stroke" />)}</svg>}
      </div>
      <div className="yr-months">{tot.map((v, i) => <span key={i} className={i === today ? 'today' : ''}>{wide ? MON[i] : MON[i][0]}{wide && <small className="tip-money">{v > 0 ? k(v) : ''}</small>}</span>)}</div>
      <p className="yr-key"><span><Dot is="now" /><span className="yr-t">Logged</span></span>{est && <span><Dot is="est" /><span className="yr-t">Estimate</span></span>}{t && <span><i className="yr-trendkey" /><span className="yr-t">Trend</span></span>}</p>
    </div>
  );
}
/** The running total: so far, then on pace, then with the What If. Drawn at the card's own width so the type stays its size. */
function Line({ side, est, gain, today, year, wide }: { side: Side; est: boolean; gain: number; today: string; year: number; wide: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(wide ? 1016 : 334);
  useLayoutEffect(() => { const el = ref.current; if (!el) return; const on = () => setW(el.clientWidth || 334); on(); const o = new ResizeObserver(on); o.observe(el); return () => o.disconnect(); }, []);
  const H = wide ? 206 : 216, L = 40, R = wide ? 76 : 4, T = wide ? 14 : 10, B = 24;
  const days = (Date.parse(`${year}-12-31`) - Date.parse(`${year}-01-01`)) / 864e5 + 1;
  const now = ((Date.parse(today) - Date.parse(`${year}-01-01`)) / 864e5 + 1) / days;
  const end = est ? side.onPace : side.earned, top = Math.max(end, end + gain, 1);
  const step = [50000, 100000, 200000, 250000, 500000, 1000000, 2000000, 2500000, 5000000, 10000000].find((x) => top / x <= 4) || 20000000;
  const max = Math.ceil(top / step) * step;
  const X = (f: number) => L + (W - L - R) * f, Y = (v: number) => H - B - (H - B - T) * (v / max);
  const at = (m: number) => (Date.UTC(year, m + 1, 1) - Date.UTC(year, 0, 1)) / 864e5 / days; // the end of a month
  const pts: [number, number][] = [[0, 0]]; let sum = 0;
  const m1 = +today.slice(5, 7) - 1;
  for (let m = 0; m <= m1; m++) { sum += side.months[m]; pts.push([m === m1 ? now : at(m), sum]); }
  const d = (p: [number, number][]) => p.map(([x, y], i) => `${i ? 'L' : 'M'}${X(x).toFixed(1)} ${Y(y).toFixed(1)}`).join(' ');
  const axis = (v: number) => (max >= 1000000 || v >= 100000 ? `$${v / 100000}k` : `$${v / 100}`);
  const near = gain !== 0 && Math.abs(Y(end) - Y(end + gain)) < 18; // the two amounts at the end never sit on each other
  const up = gain >= 0 ? -1 : 1;
  return (
    <div className="yr-graph" ref={ref} aria-hidden="true">
      <svg className="yr-linesvg" width={W} height={H}>
        {Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step).map((v) => <g key={v}><line className="grid" x1={L} x2={wide ? W - R : W} y1={Y(v)} y2={Y(v)} /><text x={0} y={Y(v) + 4}>{v ? axis(v) : '$0'}</text></g>)}
        {MON.map((m, i) => <text key={i} textAnchor="middle" x={X((i + .5) / 12)} y={H - 5}>{wide ? m : m[0]}</text>)}
        {est && gain !== 0 && <path className="if" d={d([[now, sum], [1, end + gain]])} />}
        {est && <path className="est" d={d([[now, sum], [1, end]])} />}
        <path className="now" d={d(pts)} />
        <circle className="now" cx={X(now)} cy={Y(sum)} r="5.5" />
        {est && <circle className="end" cx={X(1)} cy={Y(end)} r="4" />}{est && gain !== 0 && <circle className="endif" cx={X(1)} cy={Y(end + gain)} r="4" />}
        {wide && est && <><text className="v" x={X(1) + 12} y={Y(end) + 5 - (near ? up * 9 : 0)}>{k(end)}</text>{gain !== 0 && <text className="v if" x={X(1) + 12} y={Y(end + gain) + 5 + (near ? up * 9 : 0)}>{k(end + gain)}</text>}</>}
        {wide && (!est || now < .86) && <text className="v n" textAnchor="end" x={X(now) - 10} y={Y(sum) - 10}>{dollars(sum)}</text>}
      </svg>
      <p className="yr-key"><span><i className="yr-ln now" /><span className="yr-t">So far</span>{!wide && <b className="tip-money yr-t">{k(sum)}</b>}</span>{est && <span><i className="yr-ln est" /><span className="yr-t">On pace</span>{!wide && <b className="tip-money yr-t">{k(end)}</b>}</span>}{est && gain !== 0 && <span><i className="yr-ln if" /><span className="yr-t">What If</span>{!wide && <b className="tip-money yr-t">{k(end + gain)}</b>}</span>}</p>
    </div>
  );
}
/** The graphs in words, for a screen reader. */
function MonthTable({ side, est, year }: { side: Side; est: boolean; year: number }) {
  return <div className="sr-only"><table><caption>Tips by month, {year}</caption><thead><tr><th scope="col">Month</th><th scope="col">Logged</th>{est && <th scope="col">Estimate still to come</th>}</tr></thead>
    <tbody>{MONTHS.map((m, i) => <tr key={m}><th scope="row">{m}</th><td>{dollars(side.months[i])}</td>{est && <td>{side.est[i] > 0 ? about(side.est[i]) : 'none'}</td>}</tr>)}</tbody></table></div>;
}
