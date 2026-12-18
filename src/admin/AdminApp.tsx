// The /admin area: everything a manager needs to change the book.
import { ThemeToggle } from '../components/ThemeToggle';
import { ArchivedPage } from './archived';
import { NavLink, Navigate, Route, Routes, Link, useLocation } from 'react-router-dom';
import { ACADEMY_NAME } from '../lib/brand';
import { useSession } from '../lib/session';
import { AcceptInvite, Account, Activity, MediaLibrary, People, ResetPassword, SignIn } from './screens';
import { CollectionList, EntryEditor, PageOptions, useCollections } from './cms';
import { Loading } from './ui';
import { WineVideos } from './wine';
import { BottleScannerPage } from './scanner';
import { PhoneScanPage } from '../components/AddBottle';
import { SuperAdmin } from './super';
import { CompanyData } from './companydata';
import { BillingPage } from './BillingPage';
import { StoresPage } from './stores';
import { YourLookPage } from './yourlook';
import { LegalLinks } from '../components/Legal';
import { LookLogo } from '../components/LookLogo';
import { miseThemeNow, THEMES } from '../lib/theme';
import { useMiseMode } from '../components/ThemeToggle';
import { ManagerHome, PeoplePage, SignoffsPage, useSignoffCount } from './manager';
import { api } from '../lib/api';
import { DemoBar, DemoTour, openWelcome } from '../components/DemoTour';
import { hasChat, useChatState } from '../chat/unread';
import { openChat } from '../chat/panel';
import { needsTwoStep, TWO_STEP_HOME } from '../lib/twostep';
import { HqHome, HqNav, HqPhoneBar, HqWorking, useSuperCounts } from './hq';
import { OwedToStaffPage } from '../tips/OwedToStaff';

export default function AdminApp() {
  const { user, loaded } = useSession();
  return (
    <Routes>
      <Route path="invite/:token" element={<AcceptInvite />} />
      <Route path="reset/:token" element={<ResetPassword />} />
      <Route path="*" element={!loaded ? <Loading /> : !user ? <SignIn /> : <Shell />} />
    </Routes>
  );
}

function Shell() {
  const { user, refresh } = useSession();
  if (user?.role === 'staff') return <StaffOnly />;
  // Nov 14 (security review): a super admin works in companies only once two-step sign-in is on; until then, Your Account.
  // Nov 16: whatever admin address they opened, the address says where they are.
  if (needsTwoStep(user)) return location.pathname === TWO_STEP_HOME ? <div className="admin"><main className="admin-main" id="content"><Account /></main></div> : <Navigate to={TWO_STEP_HOME} replace />;
  return <ManagerShell user={user!} refresh={refresh} />;
}

/** Staff read the book; the admin is for owners and managers. */
function StaffOnly() {
  const { user, setUser } = useSession();
  return (
    <div className="auth"><div className="auth-card">
      <LookLogo className="auth-logo" />
      <h1>This part is for managers</h1>
      <p className="muted">You’re signed in as {user?.name}. Your training is in the book.</p>
      <div className="stack">
        <Link className="btn" to="/">Go to the Book</Link>
        <button className="link-btn" onClick={() => { void api('/api/logout', { method: 'POST' }).finally(() => setUser(null)); }}>Sign in as someone else</button>
      </div>
    </div></div>
  );
}

function ManagerShell({ user, refresh }: { user: NonNullable<ReturnType<typeof useSession>['user']>; refresh: () => Promise<void> }) {
  const { data: cols } = useCollections();
  const owner = user.role === 'owner' || user.role === 'superadmin';
  const isSuper = user.role === 'superadmin' && !user.impersonatedBy;
  const back = async () => { await api('/api/super/return', { method: 'POST' }).catch(() => {}); await refresh(); location.assign('/admin/super'); };
  // Owners, all-store managers and super admins pick the store they're working in; the page reloads for that store.
  const switchStore = async (id: number) => { await api('/api/store', { method: 'POST', body: { storeId: id } }); location.reload(); };
  const hasBook = !!user.store?.bookReady;
  // The shared library (classics, grape and region videos) is kept by super admins; everything else is the store's own.
  const library = user.role === 'superadmin' && user.teamRole !== 'support'; // Nov 16: not Mise's Support (view only)
  const signoffs = useSignoffCount();
  // Nov 16: owners add and rename their own stores (a demo's manager too: a demo has no owner; the Mise team, not Support)
  const keepsStores = !user.hq && (user.role === 'owner' || (isSuper && user.teamRole !== 'support') || (!!user.demo && user.role === 'manager'));
  const { count: chatUnread, mentions: chatMentions } = useChatState(hasChat(user));
  // Nov 16 (Figma 699:880): a super admin working in Mise Academy (HQ) gets HQ's own menu and the HQ home. Picking a
  // customer (Work Here) brings back the company admin, as before.
  const hqMode = isSuper && !!user.hq;
  const counts = useSuperCounts(hqMode);
  useMiseMode(); // Dec 4: the HQ logo follows light and dark (miseThemeNow)
  return (
    <div className={'admin' + (hqMode ? ' hq-mode' : '')}>
      {/* Nov 21 (keyboard pass): the admin gets the book's Skip to content too */}
      <a className="skip" href="#content">Skip to content</a>
      {hqMode && <HqPhoneBar user={user} counts={counts} />}
      {hqMode ? (
        <aside className="admin-side hq-side-bar">
          <div className="admin-brand"><Link to="/admin" className="admin-logo"><LookLogo t={miseThemeNow()} alt="Mise Academy, HQ home" /></Link></div>
          <HqNav user={user} counts={counts} />
          <HqWorking user={user} />
          <LegalLinks className="admin-legal" />
        </aside>
      ) : (
      <aside className="admin-side">
        <div className="admin-brand">
          {/* Nov 11: a Mise-brand company (the Mise demo) gets the Mise Academy lockup and its restaurant's name on the demo line */}
          {/* Nov 17: the look of the store being worked in (its own logo, or the company's) */}
          <Link to="/" className="admin-logo" aria-label="Back to the book"><LookLogo /></Link>
          {user.demo && <button type="button" className="demo-line admin-demo" onClick={openWelcome} aria-haspopup="dialog"><span>{user.brand === 'mise' ? user.store?.name || ACADEMY_NAME : ACADEMY_NAME}</span>{' '}<span className="demo-pill">DEMO</span></button>}
        </div>
        <span className="admin-tag">{isSuper ? 'Super Admin' : 'Admin'}</span>
        {isSuper && <span className="admin-working">Working in <strong>{user.workingInName || '—'}</strong> · <NavLink to="/admin/super">Switch</NavLink></span>}
        {user.canSwitchStore && (user.stores || []).length > 1
          ? <label className="store-switch"><span>Store</span>
              <select value={user.store?.id ?? ''} onChange={(e) => void switchStore(Number(e.target.value))}>
                {(user.stores || []).map((x) => <option key={x.id} value={x.id}>{x.name}{x.bookReady ? '' : ' · shared library'}</option>)}
              </select></label>
          : user.store && <span className="admin-working">Store: <strong>{user.store.name}</strong></span>}
        {/* Nov 16: where an owner sees their stores, they can add one */}
        {keepsStores && <Link to="/admin/stores" className="store-add-link">Add a Store</Link>}
        {/* Nov 11 (Figma 523:276): Home, then the team (a manager's daily job), then the book. */}
        <nav aria-label="Admin">
          <NavLink end to="/admin"><NavIcon d="M3 11 12 4l9 7M5 10v10h5v-6h4v6h5V10" />Home</NavLink>
          {/* Nov 11 (Figma 580:670): Team Chat under Home. The chat lives in the book, beside the pages people link. */}
          {hasChat(user) && <NavLink to="/team-chat" onClick={(e) => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); openChat(); } }}><NavIcon d="M20.5 11.5a8.5 8.5 0 0 1-12.4 7.55L3.5 20.5l1.45-4.5A8.5 8.5 0 1 1 20.5 11.5Z" />Team Chat{chatUnread > 0 && (chatMentions > 0 ? <span className="admin-count at" aria-label={`${chatMentions} ${chatMentions === 1 ? 'mention' : 'mentions'} of you, ${chatUnread} unread`}>@ {chatMentions}</span> : <span className="admin-count" aria-label={`${chatUnread} unread`}>{chatUnread}</span>)}</NavLink>}
          <p className="admin-group">Team</p>
          <NavLink to="/admin/people"><NavIcon d="M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 10a7 7 0 0 1 14 0M17 3.5a4 4 0 0 1 0 7.5M22 21a7 7 0 0 0-4-6.3" />People</NavLink>
          <NavLink to="/admin/signoffs"><NavIcon d="M3 14c3-4 5-8 7-8s-1 8 1 8 3-5 5-5-1 5 1 5h4M3 18h18" />Sign-offs{signoffs > 0 && <span className="admin-count" aria-label={`${signoffs} waiting`}>{signoffs}</span>}</NavLink>
          {/* Nov 25 (Tip Tracker, Figma 52 · 1051:4879): what the store owes its people. Its managers and owners, as themselves. */}
          {(user.role === 'owner' || user.role === 'manager') && !user.impersonatedBy && <NavLink to="/admin/owed"><NavIcon d="M12 3c4.5 0 8 1.3 8 3s-3.5 3-8 3-8-1.3-8-3 3.5-3 8-3ZM4 6v6c0 1.7 3.5 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.5 3 8 3s8-1.3 8-3v-6" />Owed to Staff</NavLink>}
          {keepsStores && <NavLink to="/admin/stores"><NavIcon d="M4 10v10h16V10M3 10l2-6h14l2 6M3 10h18M9 20v-6h6v6" />Stores</NavLink>}
          <p className="admin-group">The Book</p>
          {cols?.collections && Object.values(cols.collections).filter((c) => library || c.id !== 'classic').map((c) => <NavLink key={c.id} to={`/admin/pages/${c.id}`}>{c.label}</NavLink>)}
          {(hasBook || library) && <NavLink to="/admin/wine-videos">Wine Videos</NavLink>}
          <NavLink to="/admin/bottle-scanner">Bottle Scanner</NavLink>
          <NavLink to="/admin/media">Videos and Photos</NavLink>
          <NavLink to="/admin/archived">Archived</NavLink>
          {/* Nov 22 (Figma 877:1393): Settings → Your Look. Custom Brand owners and managers; a Foundation owner sees the
              Custom Brand card; managers and staff on Foundation don't see it at all (server/yourlook.mjs accessFor). */}
          {!hqMode && user.yourLook && user.yourLook !== 'none' && <>
            <p className="admin-group">Settings</p>
            <NavLink to="/admin/your-look"><NavIcon d="M12 3a9 9 0 1 0 0 18c1.1 0 1.8-.9 1.8-1.8 0-.5-.2-.9-.5-1.2-.3-.3-.5-.8-.5-1.2 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3ZM7.5 12a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm3-4a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm5 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z" />Your Look</NavLink>
          </>}
          <p className="admin-group">You</p>
          {owner && <NavLink to="/admin/activity">Activity</NavLink>}
          {/* Nov 14: download or delete the company's data. Owners; in a demo, its manager (the demo has no owner). */}
          {(user.role === 'owner' || (user.demo && user.role === 'manager')) && <NavLink to="/admin/company-data">Company Data</NavLink>}
          {/* Dec 18: Billing (switched off until Stripe is set up: "free while we set prices"). Owners, not demos. */}
          {user.role === 'owner' && !user.demo && !user.impersonatedBy && <NavLink to="/admin/billing">Billing</NavLink>}
          <NavLink to="/admin/account">Your Account</NavLink>
          {isSuper && <NavLink to="/admin/super" className="nav-super">Super Admin</NavLink>}
          {/* Phones (Nov 15, audit 16): the store line and the way back fold into the end of the menu strip (styles.css hides these on wider screens) */}
          {!(user.canSwitchStore && (user.stores || []).length > 1) && user.store && <span className="admin-strip-only admin-strip-store">Store: <strong>{user.store.name}</strong></span>}
          {/* Dec 9 (Tommy: "yes"): on phones, Dark Mode sits in the menu strip, so the top bar is the logo alone, like the rest of the app */}
          <ThemeToggle className="admin-strip-only admin-strip-theme" words />
          <Link to="/" className="admin-strip-only">← Back to the Book</Link>
        </nav>
        {/* Nov 16: Privacy · Terms · Help, once they're public (phones: on Your Account) */}
        <LegalLinks className="admin-legal" />
        <ThemeToggle className="admin-theme" />{/* Dec 2: Mise's light / dark */}
        <Link to="/" className="admin-back">← Back to the Book</Link>
      </aside>
      )}
      <main className="admin-main" id="content">
        {user.impersonatedBy && <div className="support-bar" role="note">Support view: you’re signed in as <strong>{user.name}</strong>{user.viewOnly ? ' (view only)' : ''}. <button className="link-btn" onClick={() => void back()}>Back to Your Account</button></div>}
        {/* Nov 16: Mise Support looks around a company and changes nothing (the server refuses any change) */}
        {isSuper && user.viewOnly && <div className="support-bar" role="note">View only: as Mise Support you can look at everything here, but not change it.</div>}
        <DemoBar />
        {user.demo && <DemoTour />}
        <PageOptions />
        <Routes>
          <Route index element={hqMode ? <HqHome /> : <ManagerHome />} />
          <Route path="pages/:col" element={<CollectionList />} />
          <Route path="pages/:col/:id" element={<EntryEditor />} />
          <Route path="wine-videos" element={<WineVideos />} />
          <Route path="bottle-scanner" element={<BottleScannerPage />} />
          <Route path="bottle-scanner/phone/:token" element={<PhoneScanPage />} />
          <Route path="media" element={<MediaLibrary />} />
          <Route path="archived" element={<ArchivedPage />} />
          {/* Nov 11: Training, Quiz Results and Team are one People screen now. The old addresses land there. */}
          <Route path="people" element={<PeoplePage />} />
          <Route path="people/managers" element={<People leadsOnly />} />
          <Route path="signoffs" element={<SignoffsPage />} />
          <Route path="owed" element={<OwedToStaffPage />} />
          <Route path="stores" element={<StoresPage />} />
          <Route path="your-look/*" element={<YourLookPage />} />
          <Route path="training" element={<ToPeople />} />
          <Route path="quizzes" element={<ToPeople />} />
          <Route path="team" element={<ToPeople />} />
          <Route path="super/*" element={<SuperAdmin />} />
          <Route path="activity" element={<Activity />} />
          <Route path="company-data" element={<CompanyData />} />
          <Route path="billing" element={<BillingPage />} />
          <Route path="account" element={<Account />} />
          <Route path="*" element={<div className="admin-page"><h1>Nothing here</h1><Link to="/admin">Go to the overview</Link></div>} />
        </Routes>
      </main>
    </div>
  );
}

/** Old addresses (Training, Quiz Results, Team) keep working: they open People, with the person if one was named. */
function ToPeople() {
  const { search } = useLocation();
  return <Navigate to={'/admin/people' + search} replace />;
}

const NavIcon = ({ d }: { d: string }) => <svg className="admin-nav-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
