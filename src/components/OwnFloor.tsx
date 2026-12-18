// The Floor Plan, built by the restaurant (Dec 18; Figma 09 · Idea Board → 57, approved by Tommy Dec 17).
//   Empty, for a manager   B1 1208:7516: drop or upload a photo of the room, how it works
//   Placing tables         B2 1208:7859 (desktop: a popover by the spot), B3 1208:8202 (phone: a sheet)
//   Read                   the plan with every table, Find a Table, and Tonight's Sections (who works which section)
// The server keeps it per store (server/ownpages.mjs: PUT /api/own/floor-plan) and hides the "read the Floor Plan" path
// step until there's a plan. Tonight's Sections uses the store's own section names (PUT /api/sections).
import { useEffect, useId, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, canEdit, uploadFile } from '../lib/api';
import { useSession } from '../lib/session';
import { useEditMode } from '../edit/state';
import { useSections } from './interact';
import { Crumbs, Title } from '../tips/TipsPage';
import '../tips/tips.css';
import './ownstory.css';
import './ownfloor.css';

export type Floor = { image: string; w: number; h: number; sections: { id: string; name: string }[]; tables: { n: string; x: number; y: number; s: string | null }[]; updatedAt?: string };

/** One colour per section, in order; white numbers read on each (≥ 4.5 : 1). */
const COLOURS = ['#2F6DB0', '#B0372F', '#151211', '#3F7A55', '#7A4E1D', '#6B4FA0', '#0F6E6E', '#A13D69', '#4F5D2F', '#3E5C8A', '#9A3D12', '#5A5550'];
const colourOf = (f: Pick<Floor, 'sections'>, s: string | null) => { const i = f.sections.findIndex((x) => x.id === s); return i < 0 ? null : COLOURS[i % COLOURS.length]; };
const byNumber = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
const tablesIn = (f: Floor, s: string | null) => f.tables.filter((t) => t.s === s).map((t) => t.n).sort(byNumber);
const nextNumber = (f: Floor) => { const nums = f.tables.map((t) => Number(t.n)).filter((n) => Number.isFinite(n)); return String(nums.length ? Math.max(...nums) + 1 : 1); };
const newId = (f: Floor) => { for (let i = 1; ; i++) if (!f.sections.some((s) => s.id === 's' + i)) return 's' + i; };
const STARTER = [{ id: 's1', name: 'Servers 1' }, { id: 's2', name: 'Servers 2' }, { id: 's3', name: 'Bar' }];
const useWideScreen = () => { const q = '(min-width: 701px)'; const [w, setW] = useState(() => matchMedia(q).matches); useEffect(() => { const m = matchMedia(q); const on = () => setW(m.matches); m.addEventListener('change', on); return () => m.removeEventListener('change', on); }, []); return w; };

const Ico = {
  pen: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>,
  up: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 16V4M6 10l6-6 6 6M4 20h16" /></svg>,
  cam: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4Z" /><circle cx="12" cy="13" r="3.5" /></svg>,
  plus: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>,
  x: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>,
  eyeoff: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.4 5.2A9.8 9.8 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.1 3.9M6.6 6.6C3.9 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6" /></svg>,
  tap: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="3" fill="currentColor" /><circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="2" /></svg>,
};

/** The page: read, empty, or (in Edit Mode, for a manager) the builder. */
export function OwnFloor({ floor, store, mainRef }: { floor: Floor | null; store: string | null; mainRef: React.RefObject<HTMLElement | null> }) {
  const { user, bump } = useSession();
  const { on, setOn } = useEditMode();
  const manager = canEdit(user) && !user?.impersonatedBy;
  const [fresh, setFresh] = useState<Floor | null>(null); // a plan photo just uploaded from the empty page, not saved yet
  useEffect(() => { document.title = 'Floor Plan · Mise'; }, []);
  const start = floor || fresh;
  if (manager && on && start) return <main ref={mainRef} className="tip os of"><FloorBuilder floor={start} onCancel={() => { setFresh(null); setTimeout(() => setOn(false)); }} onSaved={() => { setFresh(null); setTimeout(() => { setOn(false); bump(); }); }} /></main>;
  if (!floor) return <main ref={mainRef} className="tip os of"><FloorEmpty manager={manager} store={store} onPlan={(img) => { setFresh({ ...img, sections: STARTER, tables: [] }); setOn(true); }} /></main>;
  return <main ref={mainRef} className="tip os of"><FloorRead floor={floor} manager={manager} onEdit={() => setOn(true)} /></main>;
}

/** Choose or drop a photo of the room; it uploads to the company's own files. → { image, w, h } */
function usePlanUpload(onDone: (img: { image: string; w: number; h: number }) => void) {
  const [pct, setPct] = useState<number | null>(null);
  const [error, setError] = useState('');
  const send = async (f: File | undefined) => {
    if (!f) return;
    setError('');
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { setError('Choose a photo of the plan: JPG, PNG or WebP.'); return; }
    setPct(0);
    try {
      const m = await uploadFile(f, setPct);
      const size = await new Promise<{ w: number; h: number }>((res, rej) => { const i = new Image(); i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight }); i.onerror = rej; i.src = m.url || ''; });
      onDone({ image: m.url || '', ...size });
    } catch (e) { setError((e as Error).message || 'The upload stopped. Try again.'); }
    setPct(null);
  };
  return { pct, error, send };
}

/* ------------------------------------------------------------------ empty (B1) */
function FloorEmpty({ manager, store, onPlan }: { manager: boolean; store: string | null; onPlan: (img: { image: string; w: number; h: number }) => void }) {
  const up = usePlanUpload(onPlan);
  const pick = useRef<HTMLInputElement>(null), cam = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const head = <><Crumbs parts={[['Service'], ['Floor Plan']]} /><div className="tip-titlerow"><Title>Floor Plan</Title></div></>;
  if (!manager) return (
    <>{head}<section className="tip-card os-empty-staff"><h2>Not added yet</h2><p>Your managers are adding {store ? `${store}’s` : 'the'} floor plan. Table numbers and sections show up here once it’s ready.</p><Link className="tip-btn" to="/">Go to Home</Link></section></>
  );
  const steps: [string, string][] = [['Upload your plan', 'Any photo, sketch or printout of the room'], ['Tap to place each table', 'Type its number. Drag a table to move it'], ['Group tables into sections', 'Servers 1, Servers 2, Bar… Tonight’s Sections uses them']];
  return (
    <>
      {head}
      <p className="tip-subline os-sub">{store ? `${store}’s room.` : 'Your room.'} Nothing here yet.</p>
      <section className="tip-card os-ask of-ask">
        <div className={'of-drop' + (over ? ' over' : '')} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); void up.send(e.dataTransfer.files[0]); }}>
          <span className="of-drop-ic" aria-hidden="true">{Ico.up}</span>
          <h2>Drop a photo of your room</h2>
          <p>A phone photo of the paper plan by the host stand works. JPG, PNG or WebP.</p>
          {up.pct !== null ? <p className="of-progress" role="status">Uploading… {up.pct}%</p> : (
            <div className="tip-btnrow">
              <button type="button" className="tip-btn primary" onClick={() => pick.current?.click()}>{Ico.up}Upload a Plan</button>
              <button type="button" className="tip-btn" onClick={() => cam.current?.click()}>{Ico.cam}Take a Photo</button>
            </div>
          )}
          {up.error && <p className="tip-err" role="alert">{up.error}</p>}
          <input ref={pick} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { void up.send(e.target.files?.[0]); e.target.value = ''; }} />
          <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void up.send(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
        <div className="of-how">
          <p className="tip-label">How it works</p>
          <ol>{steps.map(([a, b], i) => <li key={a}><span className="os-num" aria-hidden="true">{i + 1}</span><span><strong>{a}</strong><span>{b}</span></span></li>)}</ol>
        </div>
      </section>
      <p className="os-note">{Ico.eyeoff}<span>Staff don’t see the Floor Plan in their path until it has something in it.</span></p>
    </>
  );
}

/* ------------------------------------------------------------------ the plan, with its tables */
function Plan({ floor, found, children, onTap, planRef }: { floor: Floor; found?: string; children?: React.ReactNode; onTap?: (x: number, y: number) => void; planRef?: React.RefObject<HTMLDivElement | null> }) {
  return (
    <div ref={planRef} className={'of-plan' + (onTap ? ' editing' : '')} style={{ aspectRatio: `${floor.w} / ${floor.h}` }}
      onClick={onTap ? (e) => { if (e.target !== e.currentTarget && !(e.target as Element).classList.contains('of-img')) return; const r = e.currentTarget.getBoundingClientRect(); onTap((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); } : undefined}>
      <img className="of-img" src={floor.image} alt={`Floor plan with ${floor.tables.length} table${floor.tables.length === 1 ? '' : 's'}`} draggable={false} />
      {!onTap && floor.tables.map((t) => <span key={t.n} className={'of-pin' + (colourOf(floor, t.s) ? '' : ' none') + (found === t.n ? ' found' : '')} style={{ left: `${t.x * 100}%`, top: `${t.y * 100}%`, background: colourOf(floor, t.s) || undefined }} aria-hidden="true">{t.n}</span>)}
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ read */
function FloorRead({ floor, manager, onEdit }: { floor: Floor; manager: boolean; onEdit: () => void }) {
  const [q, setQ] = useState('');
  const v = q.trim().toLowerCase();
  const hit = floor.tables.find((t) => t.n.toLowerCase() === v);
  const sec = useSections();
  const fid = useId();
  const loose = tablesIn(floor, null);
  return (
    <>
      <Crumbs parts={[['Service'], ['Floor Plan']]} />
      <div className="tip-titlerow"><Title>Floor Plan</Title>{manager && <button type="button" className="tip-btn" onClick={onEdit}>{Ico.pen}Edit Floor Plan</button>}</div>
      <div className="of-read">
        <section className="tip-card of-card" aria-label="The plan">
          <div className="of-find">
            <label htmlFor={fid} className="sr-only">Find a table</label>
            <div className="tip-input"><input id={fid} type="search" inputMode="numeric" placeholder="Find a table…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <p className="tip-hint" role="status">{v ? (hit ? `Table ${hit.n} · ${floor.sections.find((s) => s.id === hit.s)?.name || 'No section'}` : `No table ${q.trim()}`) : `${floor.tables.length} tables · ${floor.sections.length} sections`}</p>
          </div>
          <Plan floor={floor} found={hit?.n} />
        </section>
        <section className="tip-card of-card of-tonight" aria-labelledby="of-tn-h">
          <p className="tip-label">{sec.day ? new Date(sec.day + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }) : 'Tonight'}</p>
          <h2 id="of-tn-h">Tonight’s Sections</h2>
          <ul>
            {floor.sections.map((s) => (
              <li key={s.id}>
                <span className="of-dot" style={{ background: colourOf(floor, s.id) || undefined }} aria-hidden="true" />
                <span className="of-sec"><strong>{s.name}</strong><span className="of-nums">{tablesIn(floor, s.id).join('  ') || 'No tables yet'}</span></span>
                <Assign slot={s.name} manager={manager} names={sec.names} save={sec.save} />
              </li>
            ))}
          </ul>
          {loose.length > 0 && <p className="tip-hint">Not in a section: {loose.join(', ')}</p>}
        </section>
      </div>
    </>
  );
}
function Assign({ slot, manager, names, save }: { slot: string; manager: boolean; names: Record<string, string>; save: (slot: string, name: string) => Promise<void> }) {
  const name = names[slot] || '';
  const [d, setD] = useState(name);
  useEffect(() => setD(name), [name]);
  if (!manager) return <span className={'of-who' + (name ? '' : ' none')}>{name || 'Unassigned'}</span>;
  return <input className="of-assign" aria-label={`Who works ${slot} tonight`} placeholder="Unassigned" maxLength={60} value={d} onChange={(e) => setD(e.target.value)}
    onBlur={() => { if (d.trim() !== name) void save(slot, d.trim()); }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />;
}

/* ------------------------------------------------------------------ building it (B2, B3) */
type Edit = { at: number | null; n: string; s: string | null; x: number; y: number }; // at: the table's index, null = a new one
function FloorBuilder({ floor, onCancel, onSaved }: { floor: Floor; onCancel: () => void; onSaved: () => void }) {
  const [f, setF] = useState<Floor>(() => JSON.parse(JSON.stringify(floor)));
  const start = useRef(JSON.stringify(floor));
  const dirty = JSON.stringify(f) !== start.current || !floor.updatedAt;
  const [edit, setEdit] = useState<Edit | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const wide = useWideScreen();
  const planRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ i: number; moved: boolean; x0: number; y0: number } | null>(null);
  const replace = usePlanUpload((img) => setF((x) => ({ ...x, ...img })));
  const replaceRef = useRef<HTMLInputElement>(null);
  const { setTop, discard } = useEditMode();
  useEffect(() => { setTop(-2, 'floor-plan', dirty ? 1 : 0, 0); }, [dirty, setTop]);
  useEffect(() => () => { discard(); }, [discard]);
  const cancel = () => { if (dirty && !confirm('Discard your changes to the Floor Plan?')) return; discard(); onCancel(); };
  const save = async () => {
    setSaving(true); setError('');
    try { await api('/api/own/floor-plan', { method: 'PUT', body: { floor: f } }); discard(); onSaved(); }
    catch (e) { setError((e as Error).message); setSaving(false); }
  };
  const lastSection = useRef<string | null>(f.sections[0]?.id ?? null);
  const tap = (x: number, y: number) => setEdit({ at: null, n: nextNumber(f), s: lastSection.current && f.sections.some((s) => s.id === lastSection.current) ? lastSection.current : f.sections[0]?.id ?? null, x, y });
  const open = (i: number) => { const t = f.tables[i]; setEdit({ at: i, n: t.n, s: t.s, x: t.x, y: t.y }); };
  const clash = edit && f.tables.some((t, i) => i !== edit.at && t.n.toLowerCase() === edit.n.trim().toLowerCase());
  const okNumber = edit && /^[A-Za-z0-9-]{1,6}$/.test(edit.n.trim()) && !clash;
  const commit = () => {
    if (!edit || !okNumber) return;
    const t = { n: edit.n.trim(), x: edit.x, y: edit.y, s: edit.s };
    lastSection.current = edit.s;
    setF((x) => ({ ...x, tables: edit.at == null ? [...x.tables, t] : x.tables.map((o, i) => (i === edit.at ? t : o)) }));
    setEdit(null);
  };
  const removeTable = () => { if (edit?.at == null) return; setF((x) => ({ ...x, tables: x.tables.filter((_, i) => i !== edit.at) })); setEdit(null); };
  // drag a table: pointer down on a pin, move, up (a press without moving opens it)
  const down = (i: number) => (e: RPointerEvent<HTMLButtonElement>) => { (e.target as Element).setPointerCapture(e.pointerId); drag.current = { i, moved: false, x0: e.clientX, y0: e.clientY }; };
  const move = (e: RPointerEvent<HTMLButtonElement>) => {
    const d = drag.current, r = planRef.current?.getBoundingClientRect(); if (!d || !r) return;
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 5) return;
    d.moved = true;
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    setF((o) => ({ ...o, tables: o.tables.map((t, j) => (j === d.i ? { ...t, x, y } : t)) }));
  };
  const up = () => { const d = drag.current; drag.current = null; if (d && !d.moved) open(d.i); };
  const nudge = (i: number) => (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 0.02 : 0.005; const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0, dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
    if (!dx && !dy) return; e.preventDefault();
    setF((o) => ({ ...o, tables: o.tables.map((t, j) => (j === i ? { ...t, x: Math.min(1, Math.max(0, t.x + dx)), y: Math.min(1, Math.max(0, t.y + dy)) } : t)) }));
  };
  const setSection = (id: string, name: string) => setF((x) => ({ ...x, sections: x.sections.map((s) => (s.id === id ? { ...s, name } : s)) }));
  const removeSection = (id: string) => {
    const n = f.tables.filter((t) => t.s === id).length;
    if (n && !confirm(`Remove this section? Its ${n} table${n === 1 ? '' : 's'} stay on the plan without a section.`)) return;
    setF((x) => ({ ...x, sections: x.sections.filter((s) => s.id !== id), tables: x.tables.map((t) => (t.s === id ? { ...t, s: null } : t)) }));
  };
  const addSection = () => setF((x) => ({ ...x, sections: [...x.sections, { id: newId(x), name: `Section ${x.sections.length + 1}` }] }));
  const status = saving ? 'Saving…' : error || `${f.tables.length} table${f.tables.length === 1 ? '' : 's'} in ${f.sections.length} section${f.sections.length === 1 ? '' : 's'} · ${dirty ? 'staff see it when you save' : 'nothing changed yet'}`;
  // the popover sits beside the spot (desktop); on phones it's a sheet at the foot of the screen
  const popStyle = useMemo(() => {
    if (!edit || !wide) return undefined;
    // beside the spot, on the side with more room, centred on it (Idea Board 57 B2: number and section side by side)
    const left = edit.x > 0.5 ? `max(8px, calc(${edit.x * 100}% - 414px))` : `min(calc(100% - 392px), calc(${edit.x * 100}% + 30px))`;
    return { left, top: `clamp(8px, calc(${edit.y * 100}% - 100px), calc(100% - 214px))` };
  }, [edit, wide]);
  const editor = edit && (
    <div className={'of-pop' + (wide ? '' : ' sheet')} style={popStyle} role="dialog" aria-label={edit.at == null ? 'New table' : `Table ${edit.n}`} onClick={(e) => e.stopPropagation()}>
      <p className="tip-label">{edit.at == null ? 'New table' : 'Table'}</p>
      <div className="of-pop-row">
        <div className="tip-field of-num"><label htmlFor="of-n">Table number</label><div className="tip-input"><input id="of-n" autoFocus value={edit.n} maxLength={6} inputMode="numeric" onChange={(e) => setEdit({ ...edit, n: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEdit(null); }} /></div></div>
        <fieldset className="tip-field of-secs"><legend>Section</legend>
          <div className="tip-chips">
            {f.sections.map((s) => <button key={s.id} type="button" className={'tip-chip' + (edit.s === s.id ? ' on' : '')} aria-pressed={edit.s === s.id} onClick={() => setEdit({ ...edit, s: s.id })}><span className="of-dot sm" style={{ background: colourOf(f, s.id) || undefined }} aria-hidden="true" />{s.name}</button>)}
            <button type="button" className={'tip-chip' + (edit.s == null ? ' on' : '')} aria-pressed={edit.s == null} onClick={() => setEdit({ ...edit, s: null })}>No Section</button>
          </div>
        </fieldset>
      </div>
      {clash && <p className="tip-err" role="alert">Table {edit.n.trim()} is already on the plan.</p>}
      <div className="tip-btnrow">
        <button type="button" className="tip-btn primary grow" disabled={!okNumber} onClick={commit}>{edit.at == null ? 'Add Table' : 'Save Table'}</button>
        <button type="button" className="tip-btn" onClick={() => setEdit(null)}>Cancel</button>
      </div>
      {edit.at != null && <button type="button" className="tip-btn danger" onClick={removeTable}>Remove Table</button>}
    </div>
  );
  return (
    <>
      <div className="em-bar os-bar" role="region" aria-label="Edit Mode">
        <div className="em-copy"><strong>Editing Floor Plan</strong><span className={error ? 'em-error' : ''} role={error ? 'alert' : 'status'} aria-live="polite">{status}</span></div>
        <span className="em-spacer" />
        <div className="em-actions">
          <button type="button" className="em-btn quiet" onClick={() => replaceRef.current?.click()} disabled={saving || replace.pct !== null}>{replace.pct !== null ? `Uploading… ${replace.pct}%` : 'Replace Plan'}</button>
          <button type="button" className="em-btn" onClick={cancel} disabled={saving}>Cancel</button>
          <button type="button" className="em-btn primary" onClick={() => void save()} disabled={saving || !dirty}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
        <input ref={replaceRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { void replace.send(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      {replace.error && <p className="tip-err" role="alert">{replace.error}</p>}
      <Crumbs parts={[['Service'], ['Floor Plan']]} />
      <div className="of-build">
        <section className="tip-card of-card of-canvas" aria-label="The plan: tap to add a table">
          <p className="of-hint">{Ico.tap}<span>Tap the plan to add a table. Drag a table to move it.</span></p>
          <Plan floor={f} onTap={tap} planRef={planRef}>
            {f.tables.map((t, i) => (
              <button key={i} type="button" className={'of-pin' + (colourOf(f, t.s) ? '' : ' none') + (edit?.at === i ? ' found' : '')} style={{ left: `${t.x * 100}%`, top: `${t.y * 100}%`, background: colourOf(f, t.s) || undefined }}
                aria-label={`Table ${t.n}, ${f.sections.find((s) => s.id === t.s)?.name || 'no section'}. Press to change; arrow keys move it.`}
                onPointerDown={down(i)} onPointerMove={move} onPointerUp={up} onKeyDown={nudge(i)} onClick={(e) => { e.stopPropagation(); if (e.detail === 0) open(i); }}>{t.n}</button>
            ))}
            {edit?.at == null && edit && <span className="of-pin ghost" style={{ left: `${edit.x * 100}%`, top: `${edit.y * 100}%` }} aria-hidden="true">{edit.n || '?'}</span>}
            {wide && editor}
          </Plan>
        </section>
        <div className="os-side">
          <section className="tip-card os-card" aria-labelledby="of-s-h">
            <div className="os-card-head"><h2 id="of-s-h">Sections</h2><span className="os-tally">{f.tables.length} tables</span></div>
            <ul className="of-seclist">
              {f.sections.map((s) => (
                <li key={s.id}>
                  <span className="of-dot" style={{ background: colourOf(f, s.id) || undefined }} aria-hidden="true" />
                  <div className="os-pfields"><input aria-label="Section name" maxLength={40} value={s.name} onChange={(e) => setSection(s.id, e.target.value)} /><span className="of-nums">{tablesIn(f, s.id).length ? 'Tables  ' + tablesIn(f, s.id).join('  ') : 'No tables yet'}</span></div>
                  <button type="button" className="os-x" aria-label={`Remove ${s.name || 'this section'}`} onClick={() => removeSection(s.id)}>{Ico.x}</button>
                </li>
              ))}
            </ul>
            {f.sections.length < 12 && <button type="button" className="tip-btn os-addperson" onClick={addSection}>{Ico.plus}Add a Section</button>}
          </section>
          <section className="tip-card os-card">
            <p className="tip-label">After you save</p>
            <h2>Tonight’s Sections</h2>
            <p className="tip-hint">Before service, a host or manager picks who works each section. Your servers see their tables on the Floor Plan.</p>
          </section>
        </div>
      </div>
      {!wide && editor && <div className="of-sheet-back" onClick={() => setEdit(null)}>{editor}</div>}
    </>
  );
}
