// Our Story, written by the restaurant (Dec 17; Figma 09 · Idea Board → 57, 1208:6676, approved by Tommy).
//   Empty, for a manager   A1 1208:6681: what goes here, Write Your Story, and what a new person sees today
//   Writing it             A2 1208:7024 (desktop), A3 1208:7367 (phone): the Edit Mode bar, words on the left,
//                          photos and the people on the right
//   Read                   the page staff see once it's saved
// The server keeps it per store (server/ownpages.mjs: PUT /api/own/our-story) and hides the "read Our Story" path step
// until it has something in it. Every colour and face is a theme role (tips.css), so any look paints the same layout.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api, canEdit } from '../lib/api';
import { useSession } from '../lib/session';
import { useEditMode } from '../edit/state';
import { roleStyle } from '../prep/data';
import { MediaPicker } from './MediaPicker';
import { Crumbs, Title } from '../tips/TipsPage';
import '../tips/tips.css';
import './ownstory.css';

export type Story = { headline: string; paragraphs: string[]; photos: string[]; people: { name: string; role: string }[]; website: string; updatedAt?: string };
type Draft = { headline: string; body: string; photos: string[]; people: { name: string; role: string }[]; website: string };

const LIMITS = { headline: 120, body: 6000, photos: 3, people: 12 };
const siteLabel = (u: string) => u.replace(/^https?:\/\//, '').replace(/\/$/, '');
const toDraft = (s: Story | null): Draft => ({ headline: s?.headline || '', body: (s?.paragraphs || []).join('\n\n'), photos: [...(s?.photos || [])], people: (s?.people || []).map((p) => ({ ...p })), website: s?.website ? siteLabel(s.website) : '' });
const initials = (name: string) => name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
/** The look's page-title face (Mise: Instrument Serif Italic), for the headline. */
const serif = () => { const { fontFamily, fontWeight, letterSpacing } = roleStyle('pageTitle'); return { fontFamily, fontWeight, letterSpacing }; };
const words = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0);

const Ico = {
  pen: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>,
  plus: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>,
  x: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>,
  eyeoff: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.4 5.2A9.8 9.8 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.1 3.9M6.6 6.6C3.9 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6" /></svg>,
};

/** The page: read, empty, or (in Edit Mode, for a manager) the editor. */
export function OwnStory({ story, store, mainRef }: { story: Story | null; store: string | null; mainRef: React.RefObject<HTMLElement | null> }) {
  const { user, bump } = useSession();
  const { on, setOn } = useEditMode();
  const manager = canEdit(user) && !user?.impersonatedBy;
  // (after a tick: the editor's waiting change is cleared first, so turning Edit Mode off doesn't ask about it)
  useEffect(() => { document.title = 'Our Story · Mise'; }, []);
  if (manager && on) return <main ref={mainRef} className="tip os"><StoryEditor story={story} onCancel={() => setTimeout(() => setOn(false))} onSaved={() => setTimeout(() => { setOn(false); bump(); })} /></main>;
  if (!story) return <main ref={mainRef} className="tip os"><StoryEmpty manager={manager} store={store} onWrite={() => setOn(true)} /></main>;
  return <main ref={mainRef} className="tip os"><StoryRead story={story} manager={manager} onEdit={() => setOn(true)} /></main>;
}

function Head({ right }: { right?: ReactNode }) {
  return (
    <>
      <Crumbs parts={[['Our Company'], ['Our Story']]} />
      <div className="tip-titlerow"><Title>Our Story</Title>{right}</div>
    </>
  );
}

/* ------------------------------------------------------------------ empty (A1) */
function StoryEmpty({ manager, store, onWrite }: { manager: boolean; store: string | null; onWrite: () => void }) {
  if (!manager) return (
    <>
      <Head />
      <section className="tip-card os-empty-staff"><h2>Not written yet</h2><p>Your managers are writing {store ? `${store}’s` : 'your restaurant’s'} story. It shows up here once it’s ready.</p><Link className="tip-btn" to="/">Go to Home</Link></section>
    </>
  );
  const goes: [string, string][] = [['Headline', 'One line at the top'], ['The story', 'Where you came from, what you care about'], ['Photos', 'Up to 3: the room, the food, the team'], ['The people', 'Owner, chef, managers: who to ask'], ['Your website', 'A link for anyone who wants more']];
  return (
    <>
      <Head />
      <p className="tip-subline os-sub">{store ? `${store}’s own page.` : 'Your restaurant’s own page.'} Nothing here yet.</p>
      <section className="tip-card os-ask">
        <div className="os-ask-copy">
          <p className="tip-label os-accent">Step one of every path</p>
          <h2>Tell your team who you are</h2>
          <p>New people read this before their first shift: where {store || 'your restaurant'} came from, what you care about, and who they’ll work with. A few paragraphs and a photo or two is plenty.</p>
          <div className="tip-btnrow"><button type="button" className="tip-btn primary" onClick={onWrite}>{Ico.pen}Write Your Story</button></div>
        </div>
        <div className="os-goes">
          <p className="tip-label">What goes here</p>
          <ol>{goes.map(([a, b], i) => <li key={a}><span className="os-num" aria-hidden="true">{i + 1}</span><span><strong>{a}</strong><span>{b}</span></span></li>)}</ol>
        </div>
      </section>
      <p className="os-note">{Ico.eyeoff}<span>Staff don’t see Our Story in their path until it has something in it.</span></p>
    </>
  );
}

/* ------------------------------------------------------------------ read */
function StoryRead({ story, manager, onEdit }: { story: Story; manager: boolean; onEdit: () => void }) {
  return (
    <>
      <Head right={manager ? <button type="button" className="tip-btn" onClick={onEdit}>{Ico.pen}Edit Our Story</button> : undefined} />
      <article className={'os-read' + (story.photos.length || story.people.length ? ' has-side' : '')}>
        {(story.photos.length > 0 || story.people.length > 0) && (
          <aside className="os-side">
            {story.photos.length > 0 && <div className={'os-photos n' + story.photos.length}>{story.photos.map((src) => <img key={src} src={src} alt="" loading="lazy" />)}</div>}
            {story.people.length > 0 && (
              <section className="tip-card os-people" aria-labelledby="os-people-h">
                <h2 id="os-people-h">The people</h2>
                <ul>{story.people.map((p, i) => <li key={i}><span className="os-av" aria-hidden="true">{initials(p.name)}</span><span><strong>{p.name}</strong>{p.role && <span>{p.role}</span>}</span></li>)}</ul>
              </section>
            )}
          </aside>
        )}
        <div className="os-words">
          {story.headline && <p className="os-headline" style={serif()}>{story.headline}</p>}
          {story.paragraphs.map((p, i) => <p key={i} className="os-para">{p}</p>)}
          {story.website && <p className="os-site"><a href={story.website} target="_blank" rel="noopener noreferrer">{siteLabel(story.website)}<span aria-hidden="true"> ↗</span><span className="sr-only"> (opens in a new tab)</span></a></p>}
        </div>
      </article>
    </>
  );
}

/* ------------------------------------------------------------------ writing it (A2, A3) */
function StoryEditor({ story, onCancel, onSaved }: { story: Story | null; onCancel: () => void; onSaved: () => void }) {
  const [d, setD] = useState<Draft>(() => toDraft(story));
  const start = useRef(JSON.stringify(toDraft(story)));
  const dirty = JSON.stringify(d) !== start.current;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [picking, setPicking] = useState(false);
  const ids = { h: useId(), b: useId(), w: useId() };
  const grow = (el: HTMLTextAreaElement | null) => { if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; } };
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  // Unsaved changes count as one Edit Mode change (a draft the app's Edit Mode guards know: the phone's Done, Turn Off Edit
  // Mode, links and Back all ask first). Its key is -1, never an entry id; it's cleared on Save and Cancel.
  const { setTop, discard } = useEditMode();
  useEffect(() => { setTop(-1, 'our-story', dirty ? 1 : 0, 0); }, [dirty, setTop]);
  useEffect(() => () => { discard(); }, [discard]);
  const cancel = () => { if (dirty && !confirm('Discard your changes to Our Story?')) return; discard(); onCancel(); };
  const save = async () => {
    setSaving(true); setError('');
    try { await api('/api/own/our-story', { method: 'PUT', body: { story: d } }); discard(); onSaved(); }
    catch (e) { setError((e as Error).message); setSaving(false); }
  };
  const status = saving ? 'Saving…' : error || (dirty ? 'Not saved yet · staff see it when you save' : 'Nobody sees changes until you press Save');
  return (
    <>
      <div className="em-bar os-bar" role="region" aria-label="Edit Mode">
        <div className="em-copy"><strong>Editing Our Story</strong><span className={error ? 'em-error' : ''} role={error ? 'alert' : 'status'} aria-live="polite">{status}</span></div>
        <span className="em-spacer" />
        <div className="em-actions">
          <button type="button" className="em-btn" onClick={cancel} disabled={saving}>Cancel</button>
          <button type="button" className="em-btn primary" onClick={() => void save()} disabled={saving || !dirty}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </div>
      <Crumbs parts={[['Our Company'], ['Our Story']]} />
      <div className="os-editor">
        <div className="os-words">
          <div className="tip-field">
            <label htmlFor={ids.h}>Headline</label>
            <div className="tip-input os-headline-in"><textarea id={ids.h} rows={1} ref={grow} style={serif()} value={d.headline} maxLength={LIMITS.headline} placeholder="Bread, fire and a long table"
              onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} onChange={(e) => { set('headline', e.target.value.replace(/\s*\n\s*/g, ' ')); grow(e.target); }} /></div>
          </div>
          <div className="tip-field">
            <label htmlFor={ids.b}>The story</label>
            <div className="tip-input os-area"><textarea id={ids.b} value={d.body} maxLength={LIMITS.body} rows={12} placeholder="Where you came from, what you care about, and what that means on the floor. A blank line starts a new paragraph." onChange={(e) => set('body', e.target.value)} /></div>
            <p className="tip-hint os-count" aria-live="polite">{words(d.body)} words</p>
          </div>
          <div className="tip-field">
            <label htmlFor={ids.w}>Your website</label>
            <div className="tip-input"><input id={ids.w} value={d.website} maxLength={200} inputMode="url" autoComplete="url" placeholder="yourrestaurant.com" onChange={(e) => set('website', e.target.value)} /></div>
          </div>
        </div>
        <div className="os-side">
          <section className="tip-card os-card" aria-labelledby="os-ph-h">
            <div className="os-card-head"><h2 id="os-ph-h">Photos</h2><span className="os-tally">{d.photos.length} of {LIMITS.photos}</span></div>
            <div className="os-thumbs">
              {d.photos.map((src, i) => (
                <div key={src} className="os-thumb"><img src={src} alt={`Photo ${i + 1}`} />
                  <button type="button" className="os-x" aria-label={`Remove photo ${i + 1}`} onClick={() => set('photos', d.photos.filter((p) => p !== src))}>{Ico.x}</button>
                </div>
              ))}
              {d.photos.length < LIMITS.photos && <button type="button" className="os-addphoto" onClick={() => setPicking(true)}>{Ico.plus}<span>Add a Photo</span></button>}
            </div>
          </section>
          <section className="tip-card os-card" aria-labelledby="os-pp-h">
            <div className="os-card-head"><h2 id="os-pp-h">The people</h2></div>
            <ul className="os-edit-people">
              {d.people.map((p, i) => (
                <li key={i}>
                  <span className="os-av" aria-hidden="true">{initials(p.name) || '?'}</span>
                  <div className="os-pfields">
                    <input aria-label={`Person ${i + 1}: name`} placeholder="Name" maxLength={60} value={p.name} onChange={(e) => set('people', d.people.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                    <input aria-label={`Person ${i + 1}: role`} placeholder="Owner, Chef, General Manager…" maxLength={60} value={p.role} onChange={(e) => set('people', d.people.map((x, j) => (j === i ? { ...x, role: e.target.value } : x)))} />
                  </div>
                  <button type="button" className="os-x" aria-label={`Remove ${p.name || 'this person'}`} onClick={() => set('people', d.people.filter((_, j) => j !== i))}>{Ico.x}</button>
                </li>
              ))}
            </ul>
            {d.people.length < LIMITS.people && <button type="button" className="tip-btn os-addperson" onClick={() => set('people', [...d.people, { name: '', role: '' }])}>{Ico.plus}Add a Person to This Page</button>}
          </section>
          <p className="os-note">{Ico.eyeoff}<span>Your staff see this page the moment you save. It’s step one of every path.</span></p>
        </div>
      </div>
      {picking && <MediaPicker kind="image" title="Add a Photo" onClose={() => setPicking(false)} onPick={(v) => { if ('img' in v && !d.photos.includes(v.img)) set('photos', [...d.photos, v.img].slice(0, LIMITS.photos)); setPicking(false); }} />}
    </>
  );
}
