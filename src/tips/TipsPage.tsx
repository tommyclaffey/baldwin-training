// Tip Tracker (Nov 25; Tommy approved Figma 09 · Idea Board → 52, 1041:4459). A private tip log: log a shift at the end of
// the night, see this week and this month (Nov 30, Tommy: tips taken home outside the paycheck, not payroll), and keep a list of money the restaurant still owes you until it's settled.
//   /tips              Tips home (phone 1044:4605, empty 1044:4460, full week 1044:4817; desktop 1048:4845)
//   /tips?view=year    the year: what they make now, and what if (YearView.tsx)
//   /tips/owed         Owed to You (phone 1046:4673; desktop 1050:4864, with the selected item on the right)
//   /tips/owed/:id     an owed item (phone 1046:5067); on desktop the same Owed page with that item selected
//   Log a Shift (phone 1045:4629 / 1045:4794; desktop panel 1049:4853), Edit Shift (1045:4947), Mark as Settled (1046:4852)
// Only the signed-in person's own numbers ever reach this page (server/tips.mjs). Money is Archivo with tabular figures.
import { useEffect, useLayoutEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { pageTitle, roleStyle } from '../prep/data';
import { Toast, useLoad } from '../prep/ui';
import {
  centsInput, dayShort, dom, dow, FOOTNOTE, fromLine, hoursInput, hoursOf, money, monthDay, monthWords, partNow, partWord, rangeWords, reasonChips, short, toCents, WHAT_FOR,
  type Owed, type OwedList, type Reason, type Shift, type TipsPageData,
} from './data';
import { Chips, DateField, DemoData, ErrorBox, HoursField, Ico, Loading, Money, MoneyField, PrivacyPill, SettleForm, Sheet, StatusPill, Switch, TextField, useWide } from './ui';
import { YearHome } from './YearView';
import './tips.css';

export function TipsPage() {
  const { pathname } = useLocation();
  const m = /^\/tips\/owed\/(\d+)/.exec(pathname);
  const wide = useWide();
  // a new Tips page opens at its top (Dec 6: an owed item opened scrolled, its title under the phone bar); Back keeps its place
  const navType = useNavigationType();
  useLayoutEffect(() => { if (navType !== 'POP') window.scrollTo(0, 0); }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { document.title = (pathname.startsWith('/tips/owed') ? 'Owed to You' : 'Tips') + ' · Mise'; }, [pathname]);
  return <main className="tip-main">{pathname.startsWith('/tips/owed') ? (m && !wide ? <OwedItemPage id={Number(m[1])} /> : <OwedPage selected={m ? Number(m[1]) : null} />) : <TipsHome />}</main>;
}

/** The page's title in the look's page-title face (Mise: DM Serif Display italic). */
export const Title = ({ children, id }: { children: string; id?: string }) => {
  const { fontFamily, fontWeight, letterSpacing } = roleStyle('pageTitle');
  return <h1 id={id} className="tip-title" style={{ fontFamily, fontWeight, letterSpacing }}>{pageTitle(children)}</h1>;
};
export const Crumbs = ({ parts }: { parts: [string, string?][] }) => (
  <p className="tip-crumbs">{parts.map(([w, to], i) => <span key={w}>{i > 0 && <span aria-hidden="true">/</span>}{to ? <Link to={to}>{w}</Link> : w}</span>)}</p>
);
/** Signed in as someone (a super admin's support view): the page stays closed. */
export function Closed({ error }: { error: string }) {
  return (
    <div className="tip">
      <Crumbs parts={[['Private'], ['Tips']]} />
      <Title>Tips</Title>
      <section className="tip-card tip-closed">{Ico.lock(20)}<div><h2>Tips are private</h2><p>{error}</p></div></section>
    </div>
  );
}
export const closedError = (e: string) => /private to|signed in as someone|for people on a restaurant/i.test(e);

/* ------------------------------------------------------------------ Tips home */
/** Week, Month and (Dec 6) Year. */
function Toggles({ view, onPick }: { view: string; onPick: (v: string) => void }) {
  return <div className="tip-toggles" role="group" aria-label="Show">{[['week', 'Week'], ['month', 'Month'], ['year', 'Year']].map(([v, w]) => <button key={v} type="button" className={'tip-chip' + (view === v ? ' on' : '')} aria-pressed={view === v} onClick={() => onPick(v)}><span className="yr-t">{w}</span></button>)}</div>;
}
function TipsHome() {
  const [sp, setSp] = useSearchParams();
  if (sp.get('view') === 'year') return <YearHome toggles={<Toggles view="year" onPick={(v) => v !== 'year' && setSp(v === 'month' ? { view: v } : {}, { replace: true })} />} />;
  return <TipsList />;
}
function TipsList() {
  const [sp, setSp] = useSearchParams();
  const view = sp.get('view') === 'month' ? 'month' : 'week';
  const at = sp.get('at') || '';
  const { data, error, load } = useLoad<TipsPageData>(`/api/tips?view=${view}${at ? '&at=' + at : ''}`);
  const wide = useWide();
  const [sheet, setSheet] = useState<{ kind: 'log' } | { kind: 'edit'; id: number } | null>(null);
  const [toast, setToast] = useState('');
  if (error) return closedError(error) ? <Closed error={error} /> : <div className="tip"><ErrorBox error={error} retry={() => void load()} /></div>;
  if (!data) return <div className="tip"><Loading /></div>;
  const go = (next: { view?: string; at?: string | null }) => {
    const q = new URLSearchParams();
    const v = next.view ?? view; if (v !== 'week') q.set('view', v);
    const a = next.at === undefined ? at : next.at; if (a) q.set('at', a);
    setSp(q, { replace: true });
  };
  const done = (msg: string) => { setSheet(null); setToast(msg); void load(); };
  const t = data.totals;
  const month = view === 'month';
  const unit = month ? 'month' : 'week';
  const Unit = month ? 'Month' : 'Week';
  // Week: "Nov 30–Dec 6". Month: "November" (with the year on desktop, and on the phone when it isn't this year).
  const range = month ? monthWords(data.from, data.from.slice(0, 4) !== data.today.slice(0, 4)) : rangeWords(data.from, data.to);
  const thisOne = data.current;
  const lastOne = !thisOne && data.last;
  const which = thisOne ? `this ${unit}` : lastOne ? `last ${unit}` : '';
  // "This week · Nov 30–Dec 6", "Last month · October", "Week of Nov 9–15", "September"
  const head = which ? `${which[0].toUpperCase() + which.slice(1)} · ${range}` : month ? range : `Week of ${range}`;
  const listHead = thisOne ? `Shifts ${which} · ${t.count}` : `${head} · ${t.count} ${t.count === 1 ? 'shift' : 'shifts'}`;
  const noShifts = `No shifts ${which || 'that ' + unit}.${thisOne ? ' Log one at the end of the night.' : ''}`;
  const sheets = <>
    {sheet?.kind === 'log' && <LogShift data={data} onClose={() => setSheet(null)} onDone={done} />}
    {sheet?.kind === 'edit' && <EditShift id={sheet.id} onClose={() => setSheet(null)} onDone={done} />}
    {toast && <Toast text={toast} onDone={() => setToast('')} />}
  </>;
  const logBtn = (cls = '') => <button type="button" className={'tip-btn primary ' + cls} onClick={() => setSheet({ kind: 'log' })}>{Ico.plus}Log a Shift</button>;
  const toggles = <Toggles view={view} onPick={(v) => go({ view: v, at: null })} />;
  const steps = (label?: ReactNode) => (
    <div className="tip-steps">
      <button type="button" className="tip-round" aria-label={`Earlier ${unit}`} disabled={!data.prev} onClick={() => data.prev && go({ at: data.prev })}>{Ico.left}</button>
      {label}
      <button type="button" className="tip-round" aria-label={`Later ${unit}`} disabled={!data.next} onClick={() => data.next && go({ at: data.next })}>{Ico.right}</button>
    </div>
  );
  const owedLine = data.owed.count ? `${data.owed.count} ${data.owed.count === 1 ? 'item' : 'items'}${data.owed.oldest ? ' · oldest ' + monthDay(data.owed.oldest) : ''}` : 'Nothing owed right now';

  if (!data.anyShifts) return ( // first time (Figma 1044:4460)
    <div className="tip">
      <Crumbs parts={[['Private'], ['Tips']]} />
      <div className="tip-titlerow"><Title>Tips</Title><span className="tip-pills"><DemoData /><PrivacyPill /></span></div>
      <p className="tip-subline tip-what">{WHAT_FOR}</p>
      <div className="tip-empty-grid">
        <section className="tip-card tip-first">
          <p className="tip-label">No shifts yet</p>
          <h2 className="tip-serif">Log your first shift</h2>
          <p>At the end of the night, take 20 seconds: your total tips, what you tipped out and anything the house still owes you. Mise adds it up by week and by month.</p>
          <ol>
            <li><span>1</span>Your total tips: what you earned</li>
            <li><span>2</span>Tip-out and what’s still owed come off, so you see what you walked with</li>
            <li><span>3</span>Add hours if you like, to see your hourly</li>
          </ol>
          <Link to="/tips?view=year" className="tip-btn tip-firstyear">See What You Could Make</Link>
        </section>
        <Link to="/tips/owed" className="tip-owedcard">
          <span className="tip-label">Owed to You</span>
          <Money c={data.owed.remaining} className="xl" />
          <span>{data.owed.count ? owedLine : 'If the restaurant owes you cash, add it when you log a shift. It stays here until you mark it settled.'}</span>
        </Link>
      </div>
      <p className="tip-foot">{FOOTNOTE}</p>
      <MyTipsData onDone={(m) => { setToast(m); void load(); }} />
      <div className="tip-dock">{logBtn('wide')}</div>
      {sheets}
    </div>
  );

  if (wide) return ( // desktop (Figma 1048:4845)
    <div className="tip">
      <Crumbs parts={[['Private'], ['Tips']]} />
      <div className="tip-titlerow">
        <div><Title>Tips</Title><p className="tip-subline">{WHAT_FOR}</p><p className="tip-lockline">{Ico.lock(15)}Only you can see this page. Not your manager, not the owner.</p></div>
        <div className="tip-tools"><DemoData /><Link to="/tips/owed" className="tip-btn">Owed to You</Link>{logBtn()}</div>
      </div>
      <div className="tip-controls">{toggles}{steps(<span className="tip-range">{month ? monthWords(data.from, true) : rangeWords(data.from, data.to, true)}</span>)}</div>
      <div className="tip-stats">
        <Stat label="Total Tips" c={t.total} sub={`earned · ${t.count} ${t.count === 1 ? 'shift' : 'shifts'}`} />
        <Stat label="Tip-out" c={-t.tipout} sub="given out" />
        <Stat label="Still Owed" c={t.stillOwed} sub="from these shifts" />
        <Stat label="Walked With" c={t.walked} sub={t.minutes ? `${hoursOf(t.minutes)} · ${money(t.hourly!)} / h after tip-out` : 'total − tip-out − still owed'} />
        <Link to="/tips/owed" className="tip-stat dark"><span>Owed to You</span><Money c={data.owed.remaining} className="lg" /><small>{data.owed.count ? `${data.owed.count} ${data.owed.count === 1 ? 'item' : 'items'} · View` : 'View'}{Ico.chev}</small></Link>
      </div>
      <div className="tip-card tip-tablewrap">
        <table className="tip-table">
          <caption className="sr-only">Your shifts, {range}</caption>
          <thead><tr><th scope="col">Date</th><th scope="col">Shift</th><th scope="col" className="r">Hours</th><th scope="col" className="r">Total Tips</th><th scope="col" className="r">Tip-out</th><th scope="col" className="r">Still Owed</th><th scope="col" className="r">Walked With</th><th scope="col" className="r">Status</th></tr></thead>
          <tbody>
            {data.shifts.map((s) => (
              <tr key={s.id}>
                <th scope="row"><button type="button" className="tip-rowbtn" onClick={() => setSheet({ kind: 'edit', id: s.id })} aria-label={`Edit ${dayShort(s.day)}, ${partWord(s.part)}`}>{dayShort(s.day)}</button></th>
                <td>{partWord(s.part)}{s.position ? ' · ' + s.position : ''}</td>
                <td className="r tip-money">{s.minutes ? hoursOf(s.minutes).replace(' h', ' h') : ''}</td>
                <td className="r"><Money c={s.total} /></td><td className="r"><Money c={-s.tipout} /></td><td className="r">{s.stillOwed ? <Money c={s.stillOwed} /> : ''}</td><td className="r"><Money c={s.walked} /></td>
                <td className="r">{s.owed.length > 0 && <StatusPill status={rowStatus(s)} />}</td>
              </tr>
            ))}
            {!data.shifts.length && <tr><td colSpan={8} className="tip-none">{noShifts}</td></tr>}
          </tbody>
          {data.shifts.length > 0 && <tfoot><tr>
            <th scope="row">{Unit}</th><td>{t.count} {t.count === 1 ? 'shift' : 'shifts'}</td>
            <td className="r tip-money">{t.minutes ? hoursOf(t.minutes).replace(' h', ' h') : ''}</td>
            <td className="r"><Money c={t.total} /></td><td className="r"><Money c={-t.tipout} /></td><td className="r"><Money c={t.stillOwed} /></td><td className="r"><Money c={t.walked} /></td><td />
          </tr></tfoot>}
        </table>
      </div>
      <p className="tip-foot">{FOOTNOTE}</p>
      <MyTipsData onDone={(m) => { setToast(m); void load(); }} />
      {sheets}
    </div>
  );

  return ( // phone (Figma 1044:4605, 1044:4817)
    <div className="tip">
      <Crumbs parts={[['Private'], ['Tips']]} />
      <div className="tip-titlerow"><Title>Tips</Title><span className="tip-pills"><DemoData /><PrivacyPill /></span></div>
      <p className="tip-subline tip-what">{WHAT_FOR}</p>
      <div className="tip-controls">{toggles}{steps()}</div>
      <section className="tip-card tip-totals" aria-label={`Totals, ${range}`}>
        <p className="tip-label">{which ? `Total tips ${which} · ${range}` : `Total tips · ${month ? range : 'week of ' + range}`}</p>
        <div className="tip-netrow">
          <Money c={t.total} className="xxl" />
          {t.minutes > 0 && <div className="tip-hourly"><small>{hoursOf(t.minutes)} logged</small><span className="tip-money">{money(t.hourly!)} / h</span></div>}
        </div>
        <div className="tip-split">
          <div><small>Tip-out</small><Money c={-t.tipout} /></div>
          <div><small>Still owed</small><Money c={t.stillOwed} /></div>
          <div><small>Walked with</small><Money c={t.walked} /></div>
        </div>
      </section>
      <Link to="/tips/owed" className="tip-owedcard row">
        <span><span className="tip-label">Owed to You</span><Money c={data.owed.remaining} className="xl" /><span>{owedLine}</span></span>
        <span className="tip-view">View{Ico.chev}</span>
      </Link>
      <p className="tip-label tip-listhead">{listHead}</p>
      {data.shifts.length ? (
        <ul className="tip-card tip-list">
          {data.shifts.map((s) => (
            <li key={s.id}>
              <button type="button" className="tip-shiftrow" onClick={() => setSheet({ kind: 'edit', id: s.id })} aria-label={`${dayShort(s.day)}, ${partWord(s.part)}: total tips ${money(s.total)}, walked with ${money(s.walked)}. Edit`}>
                <span className="tip-date" aria-hidden="true"><small>{dow(s.day)}</small><b>{dom(s.day)}</b></span>
                <span className="tip-rowtext"><span className="tip-rowtitle">{partWord(s.part)}{s.position ? ' · ' + s.position : ''}{s.owed.length > 0 && <StatusPill status={rowStatus(s)} />}</span>
                  <small>{/* one line on a phone: the hours give way to what's owed (they're in the shift) */}{s.stillOwed ? `Walked with ${short(s.walked)} · ${short(s.stillOwed)} owed` : [hoursOf(s.minutes), `Walked with ${short(s.walked)}`].filter(Boolean).join(' · ')}</small></span>
                <span className="tip-rownet"><Money c={s.total} /><small>total tips</small></span>
                {Ico.chev}
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="tip-card tip-none">{noShifts}</p>}
      {data.shifts.length > 0 && (
        <section className="tip-card tip-weektotal" aria-label={`${Unit} total`}>
          <p className="tip-label">{Unit} total · {range}</p>
          <dl>
            <div><dt>Total tips</dt><dd><Money c={t.total} /></dd></div>
            <div><dt>Tip-out</dt><dd><Money c={-t.tipout} /></dd></div>
            <div><dt>Still owed</dt><dd><Money c={t.stillOwed} /></dd></div>
            {t.minutes > 0 && <><div><dt>Hours</dt><dd className="tip-money">{hoursOf(t.minutes)}</dd></div><div><dt>Hourly, after tip-out</dt><dd className="tip-money">{money(t.hourly!)} / h</dd></div></>}
            <div className="net"><dt>Walked with</dt><dd><Money c={t.walked} /></dd></div>
          </dl>
        </section>
      )}
      <p className="tip-foot">{FOOTNOTE}</p>
      <div className="tip-dock">{logBtn('wide')}</div>
      {sheets}
    </div>
  );
}
const rowStatus = (s: Shift) => (s.owed.some((o) => o.status === 'owed') ? 'owed' : s.owed.some((o) => o.status === 'part') ? 'part' : 'settled');
function Stat({ label, c, sub }: { label: string; c: number; sub: string }) {
  return <div className="tip-stat"><span>{label}</span><Money c={c} className="lg" /><small>{sub}</small></div>;
}

/* ------------------------------------------------------------------ Log a Shift (1045:4629, owed on 1045:4794, desktop 1049:4853) */
export function LogShift({ data, onClose, onDone }: { data: Pick<TipsPageData, 'today' | 'positions' | 'position'>; onClose: () => void; onDone: (msg: string) => void }) {
  const wide = useWide();
  const [day, setDay] = useState(data.today);
  const [part, setPart] = useState<'lunch' | 'dinner'>(partNow());
  const [position, setPosition] = useState(data.position);
  const [total, setTotal] = useState(''); const [tipout, setTipout] = useState(''); const [hours, setHours] = useState(''); const [note, setNote] = useState('');
  const [owedOn, setOwedOn] = useState(false);
  const [owedAmount, setOwedAmount] = useState(''); const [reason, setReason] = useState<Reason | null>(null); const [label, setLabel] = useState(''); const [owedNote, setOwedNote] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const c = toCents(total), o = toCents(tipout), ow = toCents(owedAmount);
  // Walked With tonight: total − tip-out − what the house still owes (Dec 6)
  const walked = c != null && o != null ? c - o - (owedOn ? ow || 0 : 0) : null;
  const submit = async (e?: FormEvent) => {
    e?.preventDefault(); setError('');
    if (!total.trim() || c == null) { setError('Enter your total tips (0 is fine).'); return; }
    if (owedOn && !ow) { setError('Enter how much the house owes you.'); return; }
    if (owedOn && !reason) { setError('Pick why the house owes you.'); return; }
    setBusy(true);
    try {
      await api('/api/tips/shifts', { method: 'POST', body: { day, part, position, total, tipout, hours, note, owed: owedOn ? { on: true, amount: owedAmount, reason, label, note: owedNote } : undefined } });
      onDone(owedOn ? `Shift saved. ${money(ow!)} added to Owed to You.` : 'Shift saved.');
    } catch (err) { setError((err as Error).message); setBusy(false); }
  };
  const foot = (
    <>
      <div className="tip-footsums">
        <p><span>Walked with tonight</span><Money c={walked ?? 0} className={walked == null ? 'muted' : ''} /></p>
        {owedOn && <p className="owed"><span>Owed to you</span><Money c={ow || 0} sign /></p>}
      </div>
      <div className="tip-btnrow">{wide && <button type="button" className="tip-btn" onClick={onClose}>Cancel</button>}<button type="button" className="tip-btn primary" disabled={busy} onClick={() => void submit()}>{busy ? 'Saving…' : 'Save Shift'}</button></div>
    </>
  );
  return (
    <Sheet kind="panel" title="Log a Shift" sub={<>{Ico.lock()}{day === data.today ? 'Tonight · only you can see this' : 'Only you can see this'}</>} onClose={onClose} foot={foot}>
      <form className="tip-form" onSubmit={(e) => void submit(e)} noValidate>
        <div className="tip-grid2 dateshift">
          <DateField label="Date" value={day} onChange={setDay} today={data.today} />
          <Chips label="Shift" value={part} onChange={setPart} options={[{ key: 'lunch', label: 'Lunch' }, { key: 'dinner', label: 'Dinner' }]} />
        </div>
        <Chips label="Position" value={position} onChange={setPosition} options={data.positions.map((p) => ({ key: p, label: p }))} />
        <MoneyField big label="Total tips" name="total" value={total} onChange={setTotal} />
        <p className="tip-hint">Everything you earned tonight. Some of it not paid out yet? Add that below as still owed.</p>
        <div className="tip-grid3">
          <MoneyField label="Tip-out given (optional)" name="tipout" value={tipout} onChange={setTipout} />
          <HoursField value={hours} onChange={setHours} />
          <TextField label="Note (optional)" name="note" value={note} onChange={setNote} placeholder="Anything to remember" />
        </div>
        <section className={'tip-owedbox' + (owedOn ? ' on' : '')}>
          <Switch on={owedOn} onChange={(v) => { setOwedOn(v); if (v && !reason) setReason('card'); }} label="Some of it is still owed" sub="Tips not paid out yet, or a short drawer" />
          {owedOn && <>
            <div className="tip-grid2 owed">
              <MoneyField big label="How much" name="owedAmount" value={owedAmount} onChange={setOwedAmount} />
              <TextField label="Note (optional)" name="owedNote" value={owedNote} onChange={setOwedNote} placeholder="House was short on cash at close" />
            </div>
            <Chips label="Why" value={reason} onChange={setReason} options={reasonChips()} />
            {reason === 'other' && <TextField label="What it’s for" name="owedLabel" value={label} onChange={setLabel} placeholder="Private party gratuity" max={80} required />}
            <p className="tip-hint">Comes off what you walked with, and shows as Still Owed until you mark it Settled.</p>
          </>}
        </section>
        {error && <p className="tip-err" role="alert">{error}</p>}
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ Edit Shift + delete (1045:4947) */
function EditShift({ id, onClose, onDone }: { id: number; onClose: () => void; onDone: (msg: string) => void }) {
  const { data, error } = useLoad<Shift>(`/api/tips/shifts/${id}`);
  const [f, setF] = useState<{ total: string; tipout: string; hours: string; note: string } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  useEffect(() => { if (data && !f) setF({ total: centsInput(data.total), tipout: centsInput(data.tipout), hours: hoursInput(data.minutes), note: data.note }); }, [data, f]);
  const set = (k: keyof NonNullable<typeof f>) => (v: string) => setF((x) => x && { ...x, [k]: v });
  const save = async () => {
    setErr(''); setBusy(true);
    try { await api(`/api/tips/shifts/${id}`, { method: 'PATCH', body: f }); onDone('Changes saved.'); } catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  const del = async () => {
    setErr(''); setBusy(true);
    try { await api(`/api/tips/shifts/${id}`, { method: 'DELETE' }); onDone('Shift deleted.'); } catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  const owedLeft = data?.owed.reduce((s, o) => s + o.remaining, 0) || 0;
  return (
    <Sheet kind="panel" title="Edit Shift" sub={data ? `${dayShort(data.day)} · ${partWord(data.part)}${data.position ? ' · ' + data.position : ''}` : ''} onClose={onClose}
      foot={f && <div className="tip-btnrow"><button type="button" className="tip-btn dark wide" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save Changes'}</button></div>}>
      {error && <ErrorBox error={error} />}
      {!f || !data ? (!error && <Loading />) : (
        <form className="tip-form" onSubmit={(e) => { e.preventDefault(); void save(); }} noValidate>
          <MoneyField big label="Total tips" name="total" value={f.total} onChange={set('total')} />
          <div className="tip-grid2">
            <MoneyField label="Tip-out given (optional)" name="tipout" value={f.tipout} onChange={set('tipout')} />
            <HoursField value={f.hours} onChange={set('hours')} />
          </div>
          <TextField label="Note (optional)" name="note" value={f.note} onChange={set('note')} />
          {data.owed.map((o) => (
            <Link key={o.id} to={`/tips/owed/${o.id}`} className="tip-fromshift"><span><strong>Owed from this shift</strong><small>{o.label}</small></span><StatusPill status={o.status} /><Money c={o.status === 'settled' ? o.amount : o.remaining} /></Link>
          ))}
          {confirm ? (
            <section className="tip-confirm" aria-labelledby="del-h">
              <h3 id="del-h">Delete this shift?</h3>
              <p>Its {money(data.total)} in tips comes off your totals.{owedLeft > 0 ? ` The ${money(owedLeft)} the house owes you stays on your Owed list.` : data.owed.length ? ' What the house owed you from it stays on your Owed list.' : ''}</p>
              <div className="tip-btnrow"><button type="button" className="tip-btn" onClick={() => setConfirm(false)}>Keep It</button><button type="button" className="tip-btn primary" disabled={busy} onClick={() => void del()}>Delete Shift</button></div>
            </section>
          ) : <button type="button" className="tip-btn ghost danger" onClick={() => setConfirm(true)}>Delete Shift</button>}
          {err && <p className="tip-err" role="alert">{err}</p>}
          <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
        </form>
      )}
    </Sheet>
  );
}

/* ------------------------------------------------------------------ Owed to You (1046:4673; desktop 1050:4864) */
function OwedPage({ selected }: { selected: number | null }) {
  const { data, error, load } = useLoad<OwedList>('/api/tips/owed');
  const wide = useWide();
  const nav = useNavigate();
  const [sheet, setSheet] = useState<{ kind: 'settle' | 'edit'; item: Owed } | { kind: 'add' } | null>(null);
  const [toast, setToast] = useState('');
  const today = todayOf();
  if (error) return closedError(error) ? <Closed error={error} /> : <div className="tip"><ErrorBox error={error} retry={() => void load()} /></div>;
  if (!data) return <div className="tip"><Loading /></div>;
  const all = [...data.open, ...data.settled];
  const pick = wide ? all.find((x) => x.id === selected) || data.open[0] || data.settled[0] || null : null;
  const done = (msg: string) => { setSheet(null); setToast(msg); void load(); };
  const n = data.open.length;
  const row = (o: Owed) => {
    const sub = o.status === 'settled' ? `${fromLine(o).replace(/ · (Lunch|Dinner)$/, '')} · Settled ${monthDay(o.settledOn!)}` : o.status === 'part' ? `${fromLine(o).replace(/ · (Lunch|Dinner)$/, '')} · ${money(o.paid)} paid${wide && o.payments.length ? ' ' + monthDay(o.payments[o.payments.length - 1].paidOn) : ''}` : fromLine(o);
    return (
      <li key={o.id} className={'tip-owed-row' + (pick?.id === o.id ? ' on' : '')}>
        <Link to={`/tips/owed/${o.id}`} className="tip-owed-link" aria-current={pick?.id === o.id ? 'true' : undefined}>
          <span className="tip-rowtext"><span className="tip-rowtitle">{o.label}</span><small>{sub}</small></span>
          {wide && <StatusPill status={o.status} />}
          <span className="tip-rownet"><Money c={o.status === 'settled' ? o.amount : o.remaining} />{o.status === 'part' && <small>left of {money(o.amount)}</small>}{!wide && <StatusPill status={o.status} />}</span>
        </Link>
        {wide && <span className="tip-rowact">{o.status !== 'settled' && <button type="button" className="tip-btn sm" onClick={() => setSheet({ kind: 'settle', item: o })} aria-label={`Mark Settled: ${o.label}, ${fromLine(o)}`}>Mark Settled</button>}</span>}
      </li>
    );
  };
  const lists = (
    <div className="tip-owedlists">
      <p className="tip-label tip-listhead">Still owed · {n}</p>
      {n ? <ul className="tip-card tip-list">{data.open.map(row)}</ul> : <p className="tip-card tip-none">Nothing owed right now. When the house owes you cash, add it when you log a shift.</p>}
      {data.settledCount > 0 && <><p className="tip-label tip-listhead">Settled · {data.settledCount}</p><ul className="tip-card tip-list">{data.settled.map(row)}</ul></>}
      <p className="tip-foot">{FOOTNOTE}</p>
    </div>
  );
  const sheets = <>
    {sheet?.kind === 'settle' && <SettleSheet item={sheet.item} today={today} onClose={() => setSheet(null)} onDone={done} />}
    {sheet?.kind === 'edit' && <EditOwed item={sheet.item} onClose={() => setSheet(null)} onDone={(m, gone) => { if (gone) nav('/tips/owed', { replace: true }); done(m); }} />}
    {sheet?.kind === 'add' && <AddOwed today={today} onClose={() => setSheet(null)} onDone={done} />}
    {toast && <Toast text={toast} onDone={() => setToast('')} />}
  </>;
  const addBtn = (cls = '') => <button type="button" className={'tip-btn primary ' + cls} onClick={() => setSheet({ kind: 'add' })}>{Ico.plus}Add Owed Money</button>;
  if (!wide) return (
    <div className="tip">
      <div className="tip-titlerow top"><Crumbs parts={[['Private'], ['Tips', '/tips'], ['Owed']]} /><span className="tip-pills"><DemoData /><PrivacyPill /></span></div>
      <Title>Owed to You</Title>
      <p className="tip-bigline"><Money c={data.remaining} className="xl" /><span>still owed · {n} {n === 1 ? 'item' : 'items'}</span></p>
      {lists}
      <div className="tip-dock">{addBtn('wide')}</div>
      {sheets}
    </div>
  );
  return (
    <div className="tip">
      <Crumbs parts={[['Private'], ['Tips', '/tips'], ['Owed']]} />
      <div className="tip-titlerow">
        <div><Title>Owed to You</Title><p className="tip-lockline">{Ico.lock(15)}Only you can see this. {money(data.remaining)} still owed across {n} {n === 1 ? 'item' : 'items'}.</p></div>
        <div className="tip-tools"><DemoData /><Link to="/tips" className="tip-btn">Back to Tips</Link>{addBtn()}</div>
      </div>
      <div className="tip-owedcols">
        {lists}
        {pick && <section className="tip-card tip-detailcard" aria-label={pick.label}><OwedDetail item={pick} today={today} onSettled={done} onEdit={() => setSheet({ kind: 'edit', item: pick })} inline /></section>}
      </div>
      {sheets}
    </div>
  );
}
const todayOf = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Detroit' });

/** An owed item: how much is left, its history, and Mark Settled (inline on desktop). */
function OwedDetail({ item: o, today, onSettled, onEdit, inline }: { item: Owed; today: string; onSettled: (msg: string) => void; onEdit: () => void; inline?: boolean }) {
  const pct = o.amount ? Math.round((o.paid / o.amount) * 100) : 0;
  const history = [...o.payments].reverse();
  return (
    <div className="tip-detail">
      {inline ? <p className="tip-detailtop"><StatusPill status={o.status} /><span>{fromLine(o)}</span></p> : null}
      <h2 className="tip-serif">{o.label}</h2>
      <p className="tip-label">{o.status === 'settled' ? `Settled ${monthDay(o.settledOn!)}${o.settledBy && o.settledBy !== 'you' ? ' by ' + o.settledBy : ''}` : 'Still owed'}</p>
      <p className="tip-bigline"><Money c={o.status === 'settled' ? o.amount : o.remaining} className="xxl" />{o.paid > 0 && o.status !== 'settled' && <span>of {money(o.amount)}</span>}</p>
      {o.paid > 0 && o.status !== 'settled' && <div className="tip-bar" role="progressbar" aria-label="Paid so far" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><i style={{ width: pct + '%' }} /></div>}
      {o.paid > 0 && o.status !== 'settled' && !inline && <p className="tip-hint">{money(o.paid)} paid · {money(o.remaining)} left</p>}
      <p className="tip-label tip-listhead">History</p>
      <ul className="tip-history">
        {history.map((p) => <li key={p.id}><span><strong>Paid {money(p.amount)}</strong><small>{dayShort(p.paidOn)} · marked by {p.by}</small></span><Money c={-p.amount} /></li>)}
        <li><span><strong>Added as owed</strong><small>{dayShort(o.day)}{o.note ? ` · “${o.note}”` : ''}</small></span><Money c={o.amount} /></li>
      </ul>
      {inline ? (o.status !== 'settled'
        ? <><h3 className="tip-h3">Mark as Settled</h3><SettleForm compact remaining={o.remaining} day={o.day} today={today} onSettle={async (b) => { await api(`/api/tips/owed/${o.id}/settle`, { method: 'POST', body: b }); onSettled(b.all ? 'Marked settled.' : 'Payment saved.'); }}
            aside={<button type="button" className="tip-btn" onClick={onEdit}>Edit</button>} /></>
        : <div className="tip-btnrow"><button type="button" className="tip-btn" onClick={onEdit}>Edit</button></div>)
        : <p className="tip-lockline sm">{Ico.lock()}Only you can see this.</p>}
    </div>
  );
}

/** Phone: an owed item on its own page (1046:5067), Edit and Mark Settled at the bottom. */
function OwedItemPage({ id }: { id: number }) {
  const { data, error, load } = useLoad<Owed>(`/api/tips/owed/${id}`);
  const nav = useNavigate();
  const [sheet, setSheet] = useState<'settle' | 'edit' | null>(null);
  const [toast, setToast] = useState('');
  const today = todayOf();
  if (error) return closedError(error) ? <Closed error={error} /> : <div className="tip"><Link to="/tips/owed" className="tip-back">{Ico.left}Owed to You</Link><ErrorBox error={error} /></div>;
  if (!data) return <div className="tip"><Loading /></div>;
  const done = (msg: string) => { setSheet(null); setToast(msg); void load(); };
  return (
    <div className="tip">
      <Link to="/tips/owed" className="tip-back">{Ico.left}Owed to You</Link>
      <Title>{data.label}</Title>
      <p className="tip-detailtop"><StatusPill status={data.status} /><span>{fromLine(data)}</span><DemoData /></p>
      <section className="tip-card tip-detailcard"><OwedDetail item={data} today={today} onSettled={done} onEdit={() => setSheet('edit')} /></section>
      <div className="tip-dock"><div className="tip-btnrow">
        <button type="button" className="tip-btn" onClick={() => setSheet('edit')}>Edit</button>
        {data.status !== 'settled' && <button type="button" className="tip-btn primary grow" onClick={() => setSheet('settle')}>Mark Settled</button>}
      </div></div>
      {sheet === 'settle' && <SettleSheet item={data} today={today} onClose={() => setSheet(null)} onDone={done} />}
      {sheet === 'edit' && <EditOwed item={data} onClose={() => setSheet(null)} onDone={(m, gone) => { if (gone) nav('/tips/owed', { replace: true, state: { toast: m } }); else done(m); }} />}
      {toast && <Toast text={toast} onDone={() => setToast('')} />}
    </div>
  );
}

export function SettleSheet({ item, today, onClose, onDone, url, who }: { item: Owed; today: string; onClose: () => void; onDone: (msg: string) => void; url?: string; who?: string }) {
  return (
    <Sheet title="Mark as Settled" onClose={onClose}>
      <div className="tip-summary"><span><strong>{who ? `${who} · ` : ''}{item.label}</strong><small>{fromLine(item)}</small></span><Money c={item.remaining} /></div>
      <SettleForm remaining={item.remaining} day={item.day} today={today} onSettle={async (b) => {
        await api(url || `/api/tips/owed/${item.id}/settle`, { method: 'POST', body: b });
        onDone(b.all ? 'Marked settled.' : 'Payment saved.');
      }} />
    </Sheet>
  );
}

/** + Add Owed Money: money the house owes that isn't from a shift logged here. */
function AddOwed({ today, onClose, onDone }: { today: string; onClose: () => void; onDone: (msg: string) => void }) {
  const [day, setDay] = useState(today);
  const [part, setPart] = useState<'lunch' | 'dinner' | null>(null);
  const [amount, setAmount] = useState(''); const [reason, setReason] = useState<Reason | null>(null); const [label, setLabel] = useState(''); const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError('');
    if (!toCents(amount)) { setError('Enter how much the house owes you.'); return; }
    if (!reason) { setError('Pick why the house owes you.'); return; }
    setBusy(true);
    try { await api('/api/tips/owed', { method: 'POST', body: { day, part, amount, reason, label, note } }); onDone(`${money(toCents(amount)!)} added to Owed to You.`); } catch (err) { setError((err as Error).message); setBusy(false); }
  };
  return (
    <Sheet title="Add Owed Money" sub={<>{Ico.lock()}Only you can see this</>} onClose={onClose}>
      <form className="tip-form" onSubmit={(e) => void submit(e)} noValidate>
        <DateField label="The day it’s from" value={day} onChange={setDay} today={today} />
        <Chips label="Shift (optional)" value={part} onChange={(v) => setPart(part === v ? null : v)} options={[{ key: 'lunch', label: 'Lunch' }, { key: 'dinner', label: 'Dinner' }]} />
        <MoneyField big label="How much" name="owedAmount" value={amount} onChange={setAmount} />
        <Chips label="Why" value={reason} onChange={setReason} options={reasonChips()} />
        {reason === 'other' && <TextField label="What it’s for" name="owedLabel" value={label} onChange={setLabel} placeholder="Private party gratuity" max={80} required />}
        <TextField label="Note (optional)" name="owedNote" value={note} onChange={setNote} />
        {error && <p className="tip-err" role="alert">{error}</p>}
        <button type="submit" className="tip-btn primary wide" disabled={busy}>{busy ? 'Saving…' : 'Add Owed Money'}</button>
      </form>
    </Sheet>
  );
}

function EditOwed({ item, onClose, onDone }: { item: Owed; onClose: () => void; onDone: (msg: string, gone?: boolean) => void }) {
  const [amount, setAmount] = useState(centsInput(item.amount)); const [reason, setReason] = useState<Reason>(item.reason);
  const [label, setLabel] = useState(item.reason === 'other' ? item.label : ''); const [note, setNote] = useState(item.note || '');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError(''); setBusy(true);
    try { await api(`/api/tips/owed/${item.id}`, { method: 'PATCH', body: { amount, reason, label, note } }); onDone('Changes saved.'); } catch (err) { setError((err as Error).message); setBusy(false); }
  };
  const del = async () => { setBusy(true); try { await api(`/api/tips/owed/${item.id}`, { method: 'DELETE' }); onDone('Owed item deleted.', true); } catch (err) { setError((err as Error).message); setBusy(false); } };
  return (
    <Sheet title="Edit Owed Money" sub={fromLine(item)} onClose={onClose}>
      <form className="tip-form" onSubmit={(e) => void submit(e)} noValidate>
        <Chips label="Why" value={reason} onChange={setReason} options={reasonChips(item.reason)} />
        {reason === 'other' && <TextField label="What it’s for" name="owedLabel" value={label} onChange={setLabel} max={80} required />}
        <MoneyField big label="How much" name="owedAmount" value={amount} onChange={setAmount} />
        {item.paid > 0 && <p className="tip-hint">{money(item.paid)} paid so far, so it can’t be less than that.</p>}
        <TextField label="Note (optional)" name="owedNote" value={note} onChange={setNote} />
        {error && <p className="tip-err" role="alert">{error}</p>}
        <button type="submit" className="tip-btn dark wide" disabled={busy}>{busy ? 'Saving…' : 'Save Changes'}</button>
        {confirm ? (
          <section className="tip-confirm" aria-labelledby="delo-h">
            <h3 id="delo-h">Delete this item?</h3>
            <p>It comes off your Owed list{item.paid > 0 ? ', with its history' : ''}. Managers stop seeing it too.</p>
            <div className="tip-btnrow"><button type="button" className="tip-btn" onClick={() => setConfirm(false)}>Keep It</button><button type="button" className="tip-btn primary" disabled={busy} onClick={() => void del()}>Delete Item</button></div>
          </section>
        ) : <button type="button" className="tip-btn ghost danger" onClick={() => setConfirm(true)}>Delete Item</button>}
      </form>
    </Sheet>
  );
}

/* ---- Your tips, your data (Dec 18; Legal + Trust items 17 + 18) ----
 * Download My Tips: a ZIP of their shifts, what they were owed and their Year settings (GET /api/tips/export).
 * Delete My Tips: their shifts and Year settings go; what the restaurant still owes them stays on its list until settled. */
function MyTipsData({ onDone }: { onDone: (msg: string) => void }) {
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api('/api/tips/delete-mine', { method: 'POST', body: { confirm: word } }); setOpen(false); setWord(''); onDone('Your tips are deleted.'); }
    catch (x) { setErr((x as Error).message); }
    setBusy(false);
  };
  return (
    <section className="tip-mydata" aria-labelledby="tip-mydata-h">
      <h2 id="tip-mydata-h" className="tip-label">Your tips, your data</h2>
      <p className="tip-hint">Only you can see these numbers. Take a copy any time, or delete them.</p>
      <div className="tip-btnrow">
        <a className="tip-btn sm" href="/api/tips/export" download>Download My Tips</a>
        <button type="button" className="tip-btn sm ghost tip-deletemine" onClick={() => setOpen(true)}>Delete My Tips</button>
      </div>
      {open && (
        <Sheet title="Delete your tips?" onClose={() => setOpen(false)}
          sub="Every shift you logged and your Year settings go, for good. What the restaurant still owes you stays on its list until it’s settled; your notes on it go.">
          <form onSubmit={(e) => void go(e)} className="tip-form">
            <TextField label="Type DELETE to confirm" name="confirm" value={word} onChange={setWord} max={10} required />
            {err && <p className="tip-err" role="alert">{err}</p>}
            <div className="tip-btnrow">
              <button type="button" className="tip-btn grow" onClick={() => setOpen(false)}>Keep Them</button>
              <button type="submit" className="tip-btn primary grow" disabled={busy || word.trim().toUpperCase() !== 'DELETE'}>{busy ? 'Deleting…' : 'Delete My Tips'}</button>
            </div>
          </form>
        </Sheet>
      )}
    </section>
  );
}
