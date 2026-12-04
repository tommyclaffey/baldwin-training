import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, SESSION_CHECK, type IndexEntry, type Legal, type User } from './api';
import { markDemo } from './demo';
import { reportProblem } from './problems';
import { setSessionBrand } from './theme';

type Session = {
  user: User | null; setupNeeded: boolean; superSetupNeeded: boolean; loaded: boolean; legal: Legal; mailOn: boolean;
  refresh: () => Promise<void>; setUser: (u: User | null) => void;
  index: IndexEntry[]; indexLoaded: boolean; reloadIndex: () => Promise<void>;
  version: number; bump: () => void;
};
const Ctx = createContext<Session>(null as never);
export const useSession = () => useContext(Ctx);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [setupNeeded, setSetup] = useState(false);
  const [superSetupNeeded, setSuperSetup] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [legal, setLegal] = useState<Legal>({ public: false, supportEmail: null });
  const [mailOn, setMailOn] = useState(false);
  // The page index comes from the server, to signed-in people only (it isn't in the public app bundle).
  const [index, setIndex] = useState<IndexEntry[]>([]);
  const [version, setVersion] = useState(0);
  const [indexLoaded, setIndexLoaded] = useState(false);

  const shown = useRef<User | null>(null); // who this tab is showing (read by the session check below)
  shown.current = user;
  const [changed, setChanged] = useState<string | null>(null);
  const load = useCallback(async (expect?: (u: User | null) => void) => {
    try {
      const me = await api<{ user: User | null; setupNeeded: boolean; superSetupNeeded: boolean; legal?: Legal; mailOn?: boolean }>('/api/me');
      expect?.(me.user);
      setMailOn(!!me.mailOn);
      setLegal(me.legal?.public ? me.legal : { public: false, supportEmail: null });
      markDemo(!!me.user?.demo);
      setSessionBrand(me.user?.brand, me.user?.lookSpec, me.user?.lookGlass); // Nov 11: the look follows the company (Nov 22: a data look brings its paint; Dec 4: and its glass switch)
      setUser(me.user); setSetup(me.setupNeeded); setSuperSetup(me.superSetupNeeded);
    } catch { setUser(null); setSessionBrand(null); }
    setLoaded(true);
  }, []);
  const refresh = useCallback(() => load(), [load]);
  // Nov 25 (Autumn's screenshot: signed in, "We couldn't find that page" on Home): if the page list didn't arrive (a
  // dropped connection, or the server restarting for an update) it was kept empty, so every page, Home included, looked
  // missing. Now it tries again a few times before giving up.
  const reloadIndex = useCallback(async () => {
    for (let i = 0; i < 4; i++) {
      try { setIndex(await api<IndexEntry[]>('/api/index')); break; }
      catch (e) {
        if (i < 3) await new Promise((r) => setTimeout(r, 800 * 2 ** i));
        else reportProblem('index', e, { attempts: 4 }); // Nov 25: still nothing after 4 tries: tell the error log
      }
    }
    setIndexLoaded(true);
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  // Dec 4 (Tommy: Super admin → Companies said "Not found." on a tab that still showed him as the super admin): a tab's
  // sign-in can change underneath it (it ends, or another tab signs in, uses Sign In As or Work Here). When the server
  // refuses a request that way (src/lib/api.ts), and when the tab comes back into view, check who this tab is now; if it
  // isn't who's on screen, show the right screen and say why.
  useEffect(() => {
    let last = 0;
    const who = (u: User | null) => (u ? `${u.id}|${u.role}|${u.impersonatedBy ?? ''}` : 'none');
    const check = () => {
      if (!loaded || Date.now() - last < 2000) return;
      last = Date.now();
      const before = shown.current;
      void load((now) => {
        if (who(now) !== who(before)) setChanged(!now ? 'You’re signed out in this tab. Your sign-in ended or changed in another tab.'
          : `This tab is now signed in as ${now.name}${now.impersonatedBy ? ' (Sign In As)' : ''}. The sign-in changed in another tab.`);
        else if (before && now && (before.workingIn ?? null) !== (now.workingIn ?? null)) setChanged(`This tab now works in ${now.workingInName || now.companyName || 'another company'}. It changed in another tab.`);
      });
    };
    const seen = () => { if (document.visibilityState === 'visible') check(); };
    window.addEventListener(SESSION_CHECK, check); window.addEventListener('focus', check); document.addEventListener('visibilitychange', seen);
    return () => { window.removeEventListener(SESSION_CHECK, check); window.removeEventListener('focus', check); document.removeEventListener('visibilitychange', seen); };
  }, [loaded, load]);
  // Load the index whenever someone signs in (or someone else does on this device).
  useEffect(() => { if (user) reloadIndex(); else { setIndex([]); setIndexLoaded(false); } }, [user?.id, user?.workingIn, reloadIndex]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Ctx.Provider value={{ user, setupNeeded, superSetupNeeded, loaded, legal, mailOn, refresh, setUser, index, indexLoaded, reloadIndex, version, bump: () => setVersion((v) => v + 1) }}>
      {children}
      {changed && (
        <div className="session-note" role="alert">
          <p>{changed}</p>
          <div className="session-note-actions">
            <button type="button" className="btn primary" onClick={() => location.assign(!user ? '/' : user.role === 'staff' ? '/' : '/admin')}>Go to Home</button>
            <button type="button" className="btn" onClick={() => setChanged(null)}>Stay Here</button>
          </div>
        </div>
      )}
    </Ctx.Provider>
  );
}
