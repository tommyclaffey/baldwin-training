// Accounts: companies, people, sign-in, staff join codes, two-step sign-in, and the super admin.
//
// Roles
//   superadmin  Tommy and the teammates he adds: the Mise team. Belongs to no company (works in Mise Academy (HQ) unless they
//               pick one). Each has a team role, Owner · Manager · Support (Nov 16, server/miseteam.mjs), checked on every
//               /api/super/* route. Two-step sign-in is required before anything opens. Only the Owner (the primary) manages the team.
//   owner       Runs a company: everything a manager can do, plus owners and managers.
//   manager     Edits the book, signs people off, manages staff and the join code.
//   staff       Reads the book and takes quizzes. Joins with the company's join code (sign-up only) and signs in with email
//               and password like everyone else (Nov 25, Figma 09 · Idea Board section 50). Staff who joined before then
//               with a PIN move over once: Set Up Your Sign-In (find your name → the old PIN one last time → email and a
//               password); after that their PIN stops working.
//
// Stores: a company oversees one or more stores (Baldwin Restaurant Group: The Baldwin, J.Baldwin's, Testa Barra).
// Each store has its own book, staff, quiz records, sign-offs and sections. Staff belong to one store; a manager to one store
// or all of them; owners and super admins work in one store at a time and can switch.
// Every query about people is scoped to the signed-in person's company, and store-level records to their store.
import { audit, now } from './db.mjs';
import { LOOKS, PLANS, DEFAULT_LOOK, DEFAULT_PLAN, lookOf, lookAllowed, looksFor, lookOfStore, storeLooksAllowed, lookInfo, isDataLook } from './looks.mjs';
import { lookPayload, accessFor } from './yourlook.mjs';
import { hqId, HQ_NAME } from './hq.mjs';
import { teamRole, teamCan, teamCans, TEAM_ROLES, GIVABLE } from './miseteam.mjs';
import {
  hashPassword, verifyPassword, burnPasswordCheck, createSession, endSession, sessionCookie, sessionCookies, sessionDays, LoginLimiter, publicUser,
  sha256, newToken, newTotpSecret, verifyTotp, otpauthUrl, newJoinCode, clientIp,
} from './auth.mjs';
import { APP_URL, mailConfigured, sendMail, resetEmail, inviteEmail, signUpEmail } from './mail.mjs';
import { signupRoutes, getReady } from './signup.mjs';
import { STATES } from './lawstate.mjs';
import { toSlug, isReserved, SLUG } from './links.mjs';
import { sharedHome } from './cms.mjs';
import { legalState } from './legal.mjs';
import { logError } from './ops.mjs';
import { wipeCompany, PROTECTED } from './companydata.mjs';
import { demoGroups } from './demo.mjs';
import { accountSlug, linkOf } from './links.mjs';
import { stateName, forgetState } from './lawstate.mjs';
import { dropTipsOf } from './tips.mjs';
import { activeTemp, activeTemps, spentTemp, tempOut, dayOf, purgeTemps, isUnusable, UNUSABLE, TEMP_DAYS, DEFAULT_TEMP_DAYS } from './temppass.mjs';

const OWNER_EMAIL = (process.env.OWNER_EMAIL || '').trim().toLowerCase();
const SUPERADMIN_EMAIL = (process.env.SUPERADMIN_EMAIL || '').trim().toLowerCase();
const STAFF_ROLES = new Set(['owner', 'manager', 'superadmin']);

const loginLimiter = new LoginLimiter(8, 15 * 60_000, 'login');
const codeLimiter = new LoginLimiter(30, 15 * 60_000, 'join-code'); // join-code lookups per address
const pinLimiter = new LoginLimiter(5, 15 * 60_000, 'pin'); // wrong PINs per person
// Nov 14 (security review): 5 every 15 minutes still let someone try 480 PINs a day, so a 4-digit PIN fell in about 10
// days. 15 wrong a day at most; a manager's Reset PIN clears both counts.
const pinDayLimiter = new LoginLimiter(15, 24 * 3600e3, 'pin-day');
// Nov 25 (section 50): accounts made with a join code, per address. The code check itself is codeLimiter.
const joinLimiter = new LoginLimiter(20, 60 * 60_000, 'join-new');
// Set Up Your Sign-In (Nov 25): the old PIN, checked once, gives a ticket for the email + password step only. 15 minutes.
const setUpTickets = new Map(); // ticket hash → { userId, at }
const SETUP_MS = 15 * 60e3;
// Two-step codes: each sign-in allowed 5 tries, but a new sign-in (with the password) gave 5 more, without end.
// 10 wrong codes per account per 15 minutes, across every sign-in.
const twoStepLimiter = new LoginLimiter(10, 15 * 60_000, 'two-step');
const tickets = new Map(); // two-step sign-in: ticket → { userId, at, tries, temp? } (temp: signed in with a temporary password)
// Temporary passwords (Nov 24, server/temppass.mjs): signing in with one gives a ticket for "Choose Your Own Password" only,
// never a session. 15 minutes; a new sign-in with the temporary one makes a new ticket.
const chooseTickets = new Map(); // ticket hash → { userId, tempId, at }
const CHOOSE_MS = 15 * 60e3;
// Password reset (Nov 11): one-time links, 24 hours. Forgot Password? is limited per address and per email.
const RESET_HOURS = 24;
const forgotIpLimiter = new LoginLimiter(10, 60 * 60_000, 'forgot-ip');
const forgotEmailLimiter = new LoginLimiter(3, 60 * 60_000, 'forgot-email');
// Invite emails (Nov 16): like Forgot Password?, a few an hour per address, and a cap per sender.
const inviteEmailLimiter = new LoginLimiter(3, 60 * 60_000, 'invite-email');
const inviteSenderLimiter = new LoginLimiter(30, 60 * 60_000, 'invite-sender');
const INVITE_DAYS = 14;
// Owners add their own stores (Nov 16). A cap per company (STORE_CAP, default 25; a super admin can add past it), and a
// small one in a demo copy, where adding stores works so it can be shown (the stores go with the demo).
const STORE_CAP = Math.max(1, Number(process.env.STORE_CAP) || 25);
export const DEMO_STORE_CAP = 3;
export const FORGOT_MESSAGE = 'If that email has an account, we’ve sent a reset link. No email? Ask an owner for a reset link.';

/** Startup: Baldwin has a join code, the super admin email is a super admin, and 30-day-old deletions are gone for good. */
export function bootAccounts(db) {
  // (not Mise Academy (HQ): nobody joins Mise's own company as staff; Nov 16)
  for (const c of db.prepare('SELECT id FROM companies WHERE join_code IS NULL AND internal = 0').all()) setJoinCode(db, c.id);
  db.prepare('UPDATE companies SET join_code = NULL WHERE internal = 1').run();
  // Every company has at least one store; staff and store-level records without a store go to the company's first store.
  for (const c of db.prepare('SELECT * FROM companies c WHERE NOT EXISTS (SELECT 1 FROM stores s WHERE s.company_id = c.id)').all()) addStore(db, c.id, c.name);
  for (const t of ['quiz_attempts', 'signoffs', 'media']) db.prepare(`UPDATE ${t} SET store_id = (SELECT id FROM stores s WHERE s.company_id = ${t}.company_id ORDER BY sort, id LIMIT 1) WHERE store_id IS NULL`).run();
  db.prepare("UPDATE users SET store_id = (SELECT id FROM stores s WHERE s.company_id = users.company_id ORDER BY sort, id LIMIT 1) WHERE role = 'staff' AND store_id IS NULL").run();
  if (SUPERADMIN_EMAIL) {
    const u = db.prepare('SELECT * FROM users WHERE email = ?').get(SUPERADMIN_EMAIL);
    const primary = db.prepare("SELECT 1 FROM users WHERE role = 'superadmin' AND super_primary = 1 AND deleted_at IS NULL").get();
    if (u && !primary) {
      db.prepare("UPDATE users SET role = 'superadmin', company_id = NULL, super_primary = 1, super_role = 'owner', deleted_at = NULL WHERE id = ?").run(u.id);
      audit(db, u.id, 'super: became primary super admin', SUPERADMIN_EMAIL);
    }
  }
  purgeDeleted(db);
  setInterval(() => purgeDeleted(db), 12 * 3600e3).unref();
}
function setJoinCode(db, companyId) {
  for (let i = 0; i < 5; i++) {
    try { const code = newJoinCode(); db.prepare('UPDATE companies SET join_code = ? WHERE id = ?').run(code, companyId); return code; } catch { /* clash: try again */ }
  }
  throw new Error('Could not make a join code');
}
export function addStore(db, companyId, name) {
  let slug = String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'store';
  while (db.prepare('SELECT 1 FROM stores WHERE company_id = ? AND slug = ?').get(companyId, slug)) slug += '-2';
  const sort = db.prepare('SELECT COUNT(*) n FROM stores WHERE company_id = ?').get(companyId).n;
  return Number(db.prepare('INSERT INTO stores(company_id, name, slug, sort, created_at) VALUES (?,?,?,?,?)').run(companyId, name, slug, sort, now()).lastInsertRowid);
}
export const storesOf = (db, companyId) => db.prepare('SELECT * FROM stores WHERE company_id = ? AND deleted_at IS NULL ORDER BY sort, id').all(companyId);
/** The store a person works in: their own (staff, store managers), or the one they switched to (owners, all-store managers, super admins). */
export function storeOf(db, u) {
  if (!u) return null;
  const company = companyOf(u);
  const stores = storesOf(db, company);
  const pick = (id) => stores.find((x) => x.id === id);
  return pick(u.store_id) || pick(u.acting_store_id) || stores[0] || null;
}
/** Can this person switch between their company's stores? */
export const switchesStores = (u) => !!u && (u.role === 'owner' || u.role === 'superadmin' || (u.role === 'manager' && !u.store_id));
// ownLook (Nov 17): the store wears a look of its own (stores.look), so its logo is that look's, even before its book is ready
const storeOut = (x) => x && { id: x.id, name: x.name, slug: x.slug, bookReady: !!x.book_ready, ...(x.look ? { ownLook: true } : {}) };
/** Nov 17: a store without The Baldwin's designed book that has its own menu loaded reads a full book from it
 *  (server/content.mjs, menuBook), so the app shows it like one (the sidebar's training card, quiz counts). */
const withMenu = (db, st) => (st && !st.bookReady && db.prepare("SELECT 1 FROM entries WHERE collection = 'recipe' AND store_id = ? AND archived_at IS NULL LIMIT 1").get(st.id) ? { ...st, ownMenu: true } : st);

/** Soft deletes are kept 30 days, then removed. */
export function purgeDeleted(db) {
  const cutoff = new Date(Date.now() - 30 * 864e5).toISOString();
  for (const c of db.prepare('SELECT id FROM companies WHERE deleted_at IS NOT NULL AND deleted_at < ?').all(cutoff)) {
    // Nov 14 (security review): this used to delete a few tables and then the company row, which its stores still pointed
    // at, so it failed on the database's foreign key rule: at startup (the server wouldn't start) and every 12 hours. It
    // also left the company's pages, uploads, prep and reads behind. Now everything that's the company's goes, stores
    // before the company (server/companydata.mjs). Mise Academy (HQ) is never removed this way: it holds the shared library
    // (The Baldwin did until Nov 19).
    if (PROTECTED.has(c.id)) continue;
    try { wipeCompany(db, c.id); } catch (e) { console.error('purge company', c.id, e); }
  }
  for (const u of db.prepare('SELECT id FROM users WHERE deleted_at IS NOT NULL AND deleted_at < ?').all(cutoff)) {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);
    db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(u.id);
    db.prepare('DELETE FROM temp_credentials WHERE user_id = ?').run(u.id);
    dropTipsOf(db, u.id); // Nov 25: their Tip Tracker records (private to them) go with them
    db.prepare('DELETE FROM users WHERE id = ?').run(u.id);
  }
  db.prepare('DELETE FROM password_resets WHERE expires_at < ?').run(new Date(Date.now() - 7 * 864e5).toISOString());
  purgeTemps(db);
}

/** The company a request works in: the person's own, or for a super admin the one they picked. Nov 16: a super admin who
 *  hasn't picked one works in Mise Academy (HQ), never a customer's account (it used to be The Baldwin, company 1). */
export const companyOf = (u) => (u ? u.company_id ?? u.acting_company_id ?? hqId() : null);
export const canEdit = (u) => !!u && STAFF_ROLES.has(u.role);
/** Who still has to move from a PIN to email + password (Nov 25, section 50; was "who signs in with a PIN"): staff with no
 *  password yet (a PIN, or a PIN a manager reset), and (Nov 16) managers promoted from staff who have a PIN and no password.
 *  Anyone with a password (their own, or a temporary one waiting: '!temporary') signs in with email. Owners and managers
 *  invited by email never do. */
const PIN_SIGN_IN = "((role = 'staff' AND password_hash IS NULL) OR (role = 'manager' AND password_hash IS NULL AND pin_hash IS NOT NULL))";

export function accountRoutes({ db, fail, sendJson, readJson, str, isSecure }) {
  const ip = clientIp;
  const validEmail = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(e || ''));
  const validPassword = (p) => String(p || '').length >= 10;
  const validPin = (p) => /^\d{4,6}$/.test(String(p || ''));
  const byId = (id) => db.prepare('SELECT u.*, c.name company_name FROM users u LEFT JOIN companies c ON c.id = u.company_id WHERE u.id = ?').get(id);
  /** The signed-in person as the app sees them: role, company, and the store they're working in. */
  const meOut = (u) => ({
    ...publicUser(u), workingIn: companyOf(u), workingInName: companyRow(companyOf(u))?.name || null, demo: !!companyRow(u.company_id)?.demo, pinSignIn: u.role === 'manager' && !u.password_hash && !!u.pin_hash, hq: !!companyRow(companyOf(u))?.internal, // Nov 16: Mise Academy (HQ) keeps one store
    // Nov 11: the look follows the company; Nov 16: its plan decides; Nov 17: the store being worked in can wear its own
    brand: lookOfStore(companyRow(companyOf(u)), storeOf(db, u)),
    lookGlass: companyRow(companyOf(u))?.look_glass !== 0, // Dec 4: Your Look's liquid glass switch (on unless turned off)
    yourLook: accessFor(u, companyRow(companyOf(u))), // Nov 22: Admin → Settings → Your Look ('full' | 'try' | 'upgrade' | 'none')
    // Nov 22 (Your Look): a look made from a website is data; its paint comes with the session (src/lib/theme.ts)
    ...(() => { const b = lookOfStore(companyRow(companyOf(u)), storeOf(db, u)); const pl = isDataLook(b) ? lookPayload(db, b) : null; return pl ? { lookSpec: pl.spec } : {}; })(),
    store: withMenu(db, storeOut(storeOf(db, u))), canSwitchStore: switchesStores(u), stores: switchesStores(u) ? storesOf(db, companyOf(u)).map(storeOut) : [],
  });
  const signIn = (res, req, user, opts = {}) => {
    const days = sessionDays(user.role);
    const token = createSession(db, user.id, { days, ...opts });
    db.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').run(now(), user.id);
    return sendJson(res, 200, { user: meOut({ ...byId(user.id), acting_company_id: opts.acting ?? null, impersonator_id: opts.impersonator ?? null }) }, { 'Set-Cookie': sessionCookies(token, { secure: isSecure(req), days }) });
  };
  const need = (c, req) => {
    if (!c.user) fail(401, 'Sign in first.');
    if (req.method !== 'GET' && req.headers['x-bt'] !== '1') fail(403, 'Request blocked.');
    return c.user;
  };
  /** A store manager only reaches their own store's people; owners, all-store managers and super admins reach the company. */
  const inScope = (actor, target) => {
    if (actor.company_id !== null && actor.company_id !== target.company_id) return false;
    if (actor.role === 'manager' && actor.store_id) return target.store_id === actor.store_id && target.role !== 'owner';
    return true;
  };
  const needManager = (c, req) => { const u = need(c, req); if (!canEdit(u)) fail(403, 'Only managers can do that.'); return u; };
  const needOwner = (c, req) => { const u = need(c, req); if (u.role !== 'owner' && u.role !== 'superadmin') fail(403, 'Only an owner can do that.'); return u; };
  // The super admin area doesn't exist for anyone else.
  const needSuper = (c, req) => {
    if (!c.user || c.user.role !== 'superadmin') fail(404, 'Not found.');
    need(c, req);
    if (c.user.impersonator_id) fail(404, 'Not found.');
    if (!c.user.totp_on) fail(403, 'Turn on two-step sign-in (Your Account) to open the super admin.');
    return c.user;
  };
  const companyRow = (id) => db.prepare('SELECT * FROM companies WHERE id = ? AND deleted_at IS NULL').get(id);
  /** A company's saved looks from Your Look (Nov 22), for the super admin's look pickers. */
  const ownLooks = (id) => db.prepare("SELECT id, name FROM looks WHERE company_id = ? AND status = 'saved' ORDER BY id").all(id).map((r) => ({ id: 'look-' + r.id, name: r.name, custom: true }));
  const staffByCode = (code) => {
    const c = db.prepare('SELECT * FROM companies WHERE join_code = ? AND deleted_at IS NULL AND internal = 0').get(String(code || '').trim().toUpperCase());
    return c || null;
  };
  // Every Super Admin line names who did it and their team role at the time (Nov 16).
  const superLog = (u, action, detail, companyId = null) => audit(db, u.id, 'super: ' + action, detail, companyId, teamRole(u));
  // The Mise team belongs to Mise Academy (HQ) (Nov 16): no company row of their own, so HQ's name stands in.
  const personOut = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, companyId: u.company_id, companyName: u.company_name ?? (u.role === 'superadmin' ? HQ_NAME : null),
    createdAt: u.created_at, lastSeenAt: u.last_seen_at, deletedAt: u.deleted_at, hasPin: !!u.pin_hash, emailSignIn: !!u.password_hash, totpOn: !!u.totp_on, superPrimary: !!u.super_primary, teamRole: teamRole(u) });
  /* Promote to Manager (Nov 16). It started as a one-time link (pick a password); since Nov 16's second pass it happens
   * straight away (the route below). Links made before then still work until they expire: an invite row with the
   * person's user id, accepted in /api/invite. */
  const promotionOf = (userId) => db.prepare('SELECT * FROM invites WHERE user_id = ? AND used_at IS NULL AND expires_at > ? ORDER BY created_at DESC LIMIT 1').get(userId, now());
  const promotionOut = (inv, storeName) => inv && { email: inv.email, storeId: inv.store_id ?? null, storeName: inv.store_id ? storeName(inv.store_id) : null, createdAt: inv.created_at, expiresAt: inv.expires_at };
  /** Who changes people's roles (Change to Staff, cancelling an old promotion link): owners, the Mise team except Support,
   *  and a demo's manager (a demo has no owner). */
  const roleChanger = (u) => u.role === 'owner' || (u.role === 'superadmin' && teamCan(u, 'change')) || (u.role === 'manager' && !!companyRow(companyOf(u))?.demo);
  /** Who promotes staff to manager (Nov 16, Tommy: "Id just promote the level in the back end by a manager/owner"): the
   *  role changers, plus managers, for the staff in the store(s) they manage. */
  const promoter = (u) => roleChanger(u) || u.role === 'manager';

  /* Password reset links (Nov 11). Only the hash is stored; a new link replaces the person's unused ones. */
  const makeReset = (t, by, via) => {
    const token = newToken();
    const expiresAt = new Date(Date.now() + RESET_HOURS * 3600e3).toISOString();
    db.prepare('DELETE FROM password_resets WHERE user_id = ? AND used_at IS NULL').run(t.id);
    db.prepare('INSERT INTO password_resets(token_hash,user_id,company_id,created_by,via,created_at,expires_at) VALUES (?,?,?,?,?,?,?)')
      .run(sha256(token), t.id, t.company_id ?? null, by?.id ?? null, via, now(), expiresAt);
    return { token, link: `/admin/reset/${token}`, expiresAt, hours: RESET_HOURS };
  };
  /** A link that still works: not used, not expired, for someone who still signs in with email. */
  const resetRow = (token) => db.prepare(`SELECT r.*, u.name, u.email, u.role, u.totp_on, b.name by_name FROM password_resets r
      JOIN users u ON u.id = r.user_id LEFT JOIN companies c ON c.id = u.company_id LEFT JOIN users b ON b.id = r.created_by
      WHERE r.token_hash = ? AND r.used_at IS NULL AND r.expires_at > ? AND u.deleted_at IS NULL AND u.email IS NOT NULL
        AND (u.company_id IS NULL OR c.deleted_at IS NULL)`).get(sha256(String(token || '')), now());
  /** Can this person get a reset link at all? Owners, managers and super admins sign in with email; staff use a PIN. */
  const resettable = (t, actor) => {
    if (t.deleted_at) fail(400, 'Restore this person first.');
    if (t.role === 'staff' || !t.email) fail(400, 'Staff sign in with a PIN. Use Reset PIN instead.');
    if (t.id === actor.id) fail(400, 'Change your own password on Your Account.');
    if (t.company_id && !companyRow(t.company_id)) fail(400, 'Restore their company first.');
  };
  /** A manager's Reset PIN also clears the wrong-PIN counts, so the person can pick a new one straight away. */
  const clearPinLimits = (id) => { pinLimiter.reset('pin|' + id); pinDayLimiter.reset('pin|' + id); };
  const resetOut = (t, r) => ({ link: r.link, expiresAt: r.expiresAt, hours: r.hours, name: t.name, email: t.email });

  /* ---- Temporary passwords (Nov 24, server/temppass.mjs) ---- */
  /** Set one: checked and permitted by the route. Staff without an email give one here (they'll sign in with it). The old
   *  password stops working (kept in prev_hash only so Cancel can put it back), they're signed out everywhere, two-step is
   *  left as it is. Never returns the value. */
  const setTemp = async (t, actor, b) => {
    const value = String(b.value ?? '');
    let email = t.email ? String(t.email).toLowerCase() : null;
    if (t.role === 'staff') {
      const e = String(b.email ?? t.email ?? '').trim().toLowerCase();
      if (!validEmail(e)) fail(400, `Add ${t.name.split(' ')[0]}’s email. They’ll sign in with it.`);
      if (db.prepare('SELECT 1 FROM users WHERE email = ? AND id != ? AND deleted_at IS NULL').get(e, t.id)) fail(409, 'Another account uses that email.');
      email = e;
    }
    if (!validPassword(value)) fail(400, 'Use at least 10 characters for the temporary password.');
    if (email && value.trim().toLowerCase() === email) fail(400, 'Don’t use their email as the temporary password.');
    const days = TEMP_DAYS.includes(Number(b.days)) ? Number(b.days) : DEFAULT_TEMP_DAYS;
    const expiresAt = new Date(Date.now() + days * 864e5).toISOString();
    const hash = await hashPassword(value);
    const fresh = byId(t.id);
    const open = activeTemp(db, t.id);
    // A second temporary one replaces the first; the old password Cancel would put back is still the one from before both.
    const prev = isUnusable(fresh.password_hash) && open ? open.prev_hash : fresh.password_hash;
    db.exec('BEGIN');
    try {
      if (email !== (fresh.email ? String(fresh.email).toLowerCase() : null)) {
        db.prepare('UPDATE users SET email = NULL WHERE email = ? AND deleted_at IS NOT NULL AND id != ?').run(email, t.id); // an archived person's old email
        db.prepare('UPDATE users SET email = ? WHERE id = ?').run(email, t.id);
      }
      db.prepare('UPDATE temp_credentials SET cancelled_at = ?, cancelled_by = ?, prev_hash = NULL WHERE user_id = ? AND used_at IS NULL AND cancelled_at IS NULL').run(now(), actor.id, t.id);
      db.prepare('INSERT INTO temp_credentials(user_id, company_id, kind, hash, prev_hash, created_by, created_at, expires_at) VALUES (?,?,?,?,?,?,?,?)')
        .run(t.id, t.company_id ?? null, 'password', hash, prev ?? null, actor.id, now(), expiresAt);
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(UNUSABLE, t.id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(t.id);
      db.prepare('DELETE FROM password_resets WHERE user_id = ? AND used_at IS NULL').run(t.id);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    for (const [k, v] of chooseTickets) if (v.userId === t.id) chooseTickets.delete(k);
    return { ok: true, name: t.name, email, days, expiresAt, until: dayOf(expiresAt) };
  };
  /** Cancel Temporary: it stops working and their old password (if they had one) works again. */
  const cancelTemp = (t, actor) => {
    const open = activeTemp(db, t.id);
    if (!open) fail(404, `${t.name} has no temporary password waiting.`);
    db.exec('BEGIN');
    try {
      if (db.prepare('UPDATE temp_credentials SET cancelled_at = ?, cancelled_by = ?, prev_hash = NULL WHERE id = ? AND used_at IS NULL AND cancelled_at IS NULL').run(now(), actor.id, open.id).changes !== 1) fail(409, 'It was just used or cancelled. Reload the page.');
      if (isUnusable(byId(t.id).password_hash)) db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(open.prev_hash ?? null, t.id);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    for (const [k, v] of chooseTickets) if (v.userId === t.id) chooseTickets.delete(k);
    return { ok: true, name: t.name };
  };
  /** Something else replaced it (a reset link used, a role change, removal): it just stops, nothing is put back. */
  const dropTemps = (userId, by = null) => {
    db.prepare('UPDATE temp_credentials SET cancelled_at = ?, cancelled_by = ?, prev_hash = NULL WHERE user_id = ? AND used_at IS NULL AND cancelled_at IS NULL').run(now(), by, userId);
    for (const [k, v] of chooseTickets) if (v.userId === userId) chooseTickets.delete(k);
  };
  /** Signed in with a temporary password: a ticket for Choose Your Own Password, nothing else. */
  const chooseTicket = (res, user, temp) => {
    const ticket = newToken();
    chooseTickets.set(sha256(ticket), { userId: user.id, tempId: temp.id, at: Date.now() });
    return sendJson(res, 200, { mustChoose: 'password', ticket, name: user.name, email: user.email });
  };
  const spentMessage = (old) => (old.used_at
    ? 'That temporary password was already used. Sign in with the one you chose, or tap Forgot Password?'
    : `That temporary password expired on ${dayOf(old.expires_at)}. Ask whoever gave it to you for a new one.`);
  /** The person saves their own: the temporary one is used up (first save wins), they're signed out everywhere else, in. */
  const choose = async (req, res) => {
    if (req.headers['x-bt'] !== '1') fail(403, 'Request blocked.');
    const b = await readJson(req);
    const key = sha256(String(b.ticket || ''));
    const tk = chooseTickets.get(key);
    if (!tk || Date.now() - tk.at > CHOOSE_MS) { chooseTickets.delete(key); fail(410, 'That took too long. Sign in again with your temporary password.'); }
    const temp = db.prepare('SELECT t.*, b.name by_name, b.role by_role FROM temp_credentials t LEFT JOIN users b ON b.id = t.created_by WHERE t.id = ?').get(tk.tempId);
    const user = byId(tk.userId);
    if (!temp || !user || user.deleted_at || temp.cancelled_at) { chooseTickets.delete(key); fail(410, 'That temporary password was cancelled. Ask for a new one.'); }
    if (temp.used_at || temp.expires_at <= now()) { chooseTickets.delete(key); fail(410, spentMessage(temp)); }
    const value = String(b.password ?? '');
    if (!validPassword(value)) fail(400, 'Use at least 10 characters for your new password.');
    if (await verifyPassword(value, temp.hash)) fail(400, 'That’s the temporary password. Choose a new one only you know.');
    if (user.email && value.trim().toLowerCase() === user.email.toLowerCase()) fail(400, 'Don’t use your email as your password. Choose something only you know.');
    if (temp.prev_hash && !isUnusable(temp.prev_hash) && (await verifyPassword(value, temp.prev_hash))) fail(400, 'That’s your old password. Choose a new one.');
    const hash = await hashPassword(value);
    db.exec('BEGIN');
    try {
      // Works once: whoever marks it used first wins (a second save in flight gets "already used").
      if (db.prepare('UPDATE temp_credentials SET used_at = ?, prev_hash = NULL WHERE id = ? AND used_at IS NULL AND cancelled_at IS NULL AND expires_at > ?').run(now(), temp.id, now()).changes !== 1) {
        db.exec('ROLLBACK'); chooseTickets.delete(key); fail(410, spentMessage({ ...temp, used_at: now() }));
      }
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, user.id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
      db.prepare('DELETE FROM password_resets WHERE user_id = ? AND used_at IS NULL').run(user.id);
      db.exec('COMMIT');
    } catch (e) { if (db.isTransaction) db.exec('ROLLBACK'); throw e; }
    chooseTickets.delete(key);
    const how = `after a temporary password from ${temp.by_name || 'an admin'}`;
    audit(db, user.id, 'chose own password', how, user.company_id);
    if (temp.by_role === 'superadmin' || user.role === 'superadmin') audit(db, user.id, 'super: chose own password', how, user.company_id);
    return signIn(res, req, byId(user.id));
  };

  /* Invite emails (Nov 16): every invite link also goes by email when email is set up. The link is still
   * shown, to copy. Never in a demo; a few an hour per address (like Forgot Password?) and 30 an hour per sender; a failed
   * send goes to the errors table. Answers { on, sent, reason } (reason: off · demo · limit · failed). */
  const placeOf = (companyId, storeId) => (storeId && db.prepare('SELECT name FROM stores WHERE id = ?').get(storeId)?.name)
    || (companyId && db.prepare('SELECT name FROM companies WHERE id = ?').get(companyId)?.name) || null;
  const deliver = async (actor, to, mail, companyId, where) => {
    const on = mailConfigured();
    if (companyId && companyRow(companyId)?.demo) return { on, sent: false, reason: 'demo' };
    if (!on) return { on, sent: false, reason: 'off' };
    if (!inviteEmailLimiter.check(to) || !inviteSenderLimiter.check('u' + actor.id)) return { on, sent: false, reason: 'limit' };
    inviteEmailLimiter.record(to); inviteSenderLimiter.record('u' + actor.id);
    try { await sendMail({ to, ...mail }); return { on, sent: true, reason: null }; }
    catch (e) { console.error('[mail] invite email failed', e.message); logError(db, 'server', where, e, actor.id); return { on, sent: false, reason: 'failed' }; }
  };
  const mailInvite = (actor, to, link, role, companyId, storeId, where) =>
    deliver(actor, to, inviteEmail({ email: to, url: APP_URL + link, days: INVITE_DAYS, role, place: placeOf(companyId, storeId), by: actor.name }), companyId, where);
  const sentNote = (m) => (m.sent ? ' · emailed' : '');

  /* Stores (Nov 16): owners add and rename their own company's stores. Managers can't (a demo's manager can: a demo has
   * no owner); the Mise team can, working in the company (not Support). */
  const storeKeeper = (u) => u.role === 'owner' || (u.role === 'superadmin' && teamCan(u, 'editCompany')) || (u.role === 'manager' && !!companyRow(companyOf(u))?.demo);
  const storeCap = (co) => (co.demo ? DEMO_STORE_CAP : STORE_CAP);
  const sameName = (cid, name, except = 0) => db.prepare('SELECT 1 FROM stores WHERE company_id = ? AND deleted_at IS NULL AND name = ? COLLATE NOCASE AND id != ?').get(cid, name, except);

  // Start Your Restaurant (Nov 25, server/signup.mjs)
  const signup = signupRoutes({ db, fail, sendJson, readJson, str, ip, validEmail, validPassword, hashPassword, verifyPassword, sha256, newToken, signIn, LoginLimiter,
    accountSlug, toSlug, isReserved, SLUG, STATES, stateName, setJoinCode, addStore, audit, DEFAULT_LOOK, PLANS, STORE_CAP, mailConfigured, sendMail, signUpEmail, APP_URL, logError,
    libraryCounts: () => { const h = sharedHome(); return {
      classics: db.prepare("SELECT COUNT(*) n FROM entries WHERE collection = 'classic' AND store_id = ? AND archived_at IS NULL").get(h.store).n,
      videos: db.prepare("SELECT COUNT(*) n FROM wine_videos WHERE store_id = ? AND key NOT LIKE 'wine:%'").get(h.store).n } } });

  return async function route(req, res, url, c) {
    const m = req.method, p = url.pathname, parts = p.split('/').filter(Boolean);
    if ((p === '/api/sign-up' || p.startsWith('/api/sign-up/')) && (await signup(req, res, url, c)) !== false) return;

    /* ---- who's signed in ---- */
    if (p === '/api/me' && m === 'GET') {
      const users = db.prepare('SELECT COUNT(*) n FROM users').get().n;
      const superNeeded = !!SUPERADMIN_EMAIL && !db.prepare("SELECT 1 FROM users WHERE role = 'superadmin' AND deleted_at IS NULL").get();
      const me = c.user ? meOut(c.user) : null;
      // Nov 16: Privacy, Terms and Help go public (and their links show) once content/legal.md's blanks are filled
      const legal = legalState();
      return sendJson(res, 200, { user: me, setupNeeded: users === 0, superSetupNeeded: superNeeded, legal: { public: legal.filled, supportEmail: legal.filled ? legal.values.supportEmail : null },
        // Nov 16: invite buttons say Send Invite once email is set up (Create Invite Link until then). Never in a demo.
        mailOn: mailConfigured() && !me?.demo });
    }

    /* ---- first accounts: the company owner (OWNER_EMAIL) and the primary super admin (SUPERADMIN_EMAIL) ---- */
    if (p === '/api/setup' && m === 'POST') {
      const b = await readJson(req);
      const email = String(b.email || '').trim().toLowerCase();
      if (!str(b.name, 80)) fail(400, 'Add your name.');
      if (!validPassword(b.password)) fail(400, 'Use at least 10 characters for the password.');
      if (SUPERADMIN_EMAIL && email === SUPERADMIN_EMAIL && !db.prepare("SELECT 1 FROM users WHERE role = 'superadmin' AND deleted_at IS NULL").get()) {
        if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) fail(409, 'That email already has an account. Sign in instead.');
        const r = db.prepare("INSERT INTO users(email,name,role,password_hash,super_primary,super_role,created_at) VALUES (?,?,'superadmin',?,1,'owner',?)").run(email, str(b.name, 80), await hashPassword(b.password), now());
        audit(db, Number(r.lastInsertRowid), 'super: setup', email);
        return signIn(res, req, byId(Number(r.lastInsertRowid)));
      }
      if (db.prepare('SELECT COUNT(*) n FROM users').get().n > 0) fail(409, 'The owner account already exists. Sign in instead.');
      if (!OWNER_EMAIL) fail(503, 'Setup is off: OWNER_EMAIL isn’t set on the server.');
      if (email !== OWNER_EMAIL) fail(403, 'That email can’t set up this app. Use the owner’s email.');
      const r = db.prepare("INSERT INTO users(company_id,email,name,role,password_hash,created_at) VALUES (1,?,?,'owner',?,?)").run(OWNER_EMAIL, str(b.name, 80), await hashPassword(b.password), now());
      audit(db, Number(r.lastInsertRowid), 'setup', OWNER_EMAIL, 1);
      return signIn(res, req, byId(Number(r.lastInsertRowid)));
    }

    /* ---- email + password (owners, managers, super admins), then a code if two-step is on ---- */
    if (p === '/api/login' && m === 'POST') {
      const b = await readJson(req);
      const email = String(b.email || '').trim().toLowerCase();
      const key = email + '|' + ip(req);
      if (!loginLimiter.check(key)) fail(429, 'Too many tries. Wait 15 minutes, then try again.');
      // Nov 24 (Tommy: "you sign in with email and password"): staff too, once they have an email and a password (a
      // temporary password is how they get one today). Staff without a password still can't: there's nothing to match.
      const user = db.prepare("SELECT u.* FROM users u LEFT JOIN companies c ON c.id = u.company_id WHERE u.email = ? AND u.deleted_at IS NULL AND (u.company_id IS NULL OR c.deleted_at IS NULL)").get(email);
      // Nov 24: a temporary password opens Choose Your Own Password (after the two-step code, if that's on), never the app.
      const temp = user && activeTemp(db, user.id);
      if (temp && (await verifyPassword(b.password, temp.hash))) {
        loginLimiter.reset(key);
        if (user.totp_on) {
          const ticket = newToken();
          tickets.set(sha256(ticket), { userId: user.id, at: Date.now(), tries: 0, temp: temp.id });
          return sendJson(res, 200, { needCode: true, ticket });
        }
        return chooseTicket(res, user, temp);
      }
      const ok = user && user.password_hash && !isUnusable(user.password_hash) ? await verifyPassword(b.password, user.password_hash) : (await burnPasswordCheck(b.password), false);
      if (!ok) {
        loginLimiter.record(key);
        // A temporary password typed again after it was used or expired says so (only someone who knows it learns anything)
        const old = user && spentTemp(db, user.id);
        if (old && (await verifyPassword(b.password, old.hash))) fail(401, spentMessage(old));
        fail(401, 'That email and password don’t match. Try again, or reset it below.');
      }
      loginLimiter.reset(key);
      if (user.totp_on) {
        const ticket = newToken();
        tickets.set(sha256(ticket), { userId: user.id, at: Date.now(), tries: 0 });
        return sendJson(res, 200, { needCode: true, ticket });
      }
      audit(db, user.id, 'login', null, user.company_id);
      return signIn(res, req, user);
    }
    if (p === '/api/login/code' && m === 'POST') {
      const b = await readJson(req);
      const t = tickets.get(sha256(String(b.ticket || '')));
      if (!t || Date.now() - t.at > 5 * 60e3) fail(410, 'That sign-in timed out. Enter your email and password again.');
      const user = byId(t.userId);
      if (!twoStepLimiter.check('u' + t.userId)) fail(429, 'Too many wrong codes. Wait 15 minutes, then try again.');
      if (!user || user.deleted_at || !verifyTotp(user.totp_secret, b.code)) {
        twoStepLimiter.record('u' + t.userId);
        if (++t.tries >= 5) tickets.delete(sha256(String(b.ticket)));
        fail(401, 'That code isn’t right. Use the newest code in your authenticator app.');
      }
      twoStepLimiter.reset('u' + t.userId);
      tickets.delete(sha256(String(b.ticket)));
      if (t.temp) {
        // Two-step stays on with a temporary password: the code first, then Choose Your Own Password.
        const temp = activeTemp(db, user.id);
        if (!temp || temp.id !== t.temp) fail(410, 'That temporary password stopped working. Ask for a new one.');
        return chooseTicket(res, user, temp);
      }
      audit(db, user.id, 'login', 'two-step', user.company_id);
      return signIn(res, req, user);
    }
    if (p === '/api/login/choose' && m === 'POST') return choose(req, res);
    if (p === '/api/logout' && m === 'POST') {
      endSession(db, c.token);
      return sendJson(res, 200, { ok: true }, { 'Set-Cookie': sessionCookies('', { clear: true, secure: isSecure(req) }) });
    }
    if (p === '/api/password' && m === 'POST') {
      const u = need(c, req);
      const b = await readJson(req);
      if (!u.password_hash || !(await verifyPassword(b.current, u.password_hash))) fail(400, 'Your current password isn’t right.');
      if (!validPassword(b.next)) fail(400, 'Use at least 10 characters for the new password.');
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(await hashPassword(b.next), u.id);
      db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(u.id, sha256(c.token));
      db.prepare('DELETE FROM password_resets WHERE user_id = ? AND used_at IS NULL').run(u.id);
      audit(db, u.id, 'password', null, u.company_id);
      return sendJson(res, 200, { ok: true });
    }

    /* ---- Forgot Password? The same answer for every email, so nobody can find out which emails have accounts. ---- */
    if (p === '/api/password/forgot' && m === 'POST') {
      if (req.headers['x-bt'] !== '1') fail(403, 'Request blocked.');
      const b = await readJson(req);
      const email = String(b.email || '').trim().toLowerCase();
      if (!validEmail(email)) fail(400, 'Enter a valid email address.');
      if (!forgotIpLimiter.check(ip(req))) fail(429, 'Too many tries. Wait an hour, then try again.');
      forgotIpLimiter.record(ip(req));
      const reply = () => sendJson(res, 200, { ok: true, message: FORGOT_MESSAGE });
      // A few emails an hour per address at most; past that, the same answer and nothing sent.
      if (!forgotEmailLimiter.check(email)) return reply();
      forgotEmailLimiter.record(email);
      // Nov 25 (section 50): staff sign in with email too, so they can reset it the same way
      const t = db.prepare(`SELECT u.* FROM users u LEFT JOIN companies c ON c.id = u.company_id WHERE u.email = ? AND u.deleted_at IS NULL
        AND (u.company_id IS NULL OR (c.deleted_at IS NULL AND IFNULL(c.demo, 0) = 0))`).get(email);
      const tag = t?.role === 'superadmin' ? 'super: ' : '';
      if (!mailConfigured()) {
        console.log('[mail] Forgot Password asked for, but email isn’t set up (RESEND_API_KEY and MAIL_FROM). Nothing sent.');
        if (t) audit(db, t.id, tag + 'reset asked', 'email isn’t set up, so nothing was sent', t.company_id);
        return reply();
      }
      if (t) {
        const r = makeReset(t, null, 'email');
        audit(db, t.id, tag + 'reset email', null, t.company_id);
        // Not awaited: a real email shouldn't answer slower than an unknown one.
        // The restaurant's name in the email (Tommy, Nov 11): their store, else their company; the sender stays MAIL_FROM.
        const place = (t.store_id && db.prepare('SELECT name FROM stores WHERE id = ?').get(t.store_id)?.name)
          || (t.company_id && db.prepare('SELECT name FROM companies WHERE id = ?').get(t.company_id)?.name) || null;
        void sendMail({ to: t.email, ...resetEmail({ name: t.name, email: t.email, url: APP_URL + r.link, hours: r.hours, place }) })
          .catch((e) => { console.error('[mail] reset email failed', e.message); logError(db, 'server', '/api/password/forgot', e, t.id); });
      }
      return reply();
    }

    /* ---- a reset link: pick a new password, then you're signed in (two-step still asks for its code) ---- */
    if (parts[1] === 'reset' && parts[2] && !parts[3]) {
      const r = resetRow(parts[2]);
      if (m === 'GET') return sendJson(res, 200, r ? { valid: true, name: r.name, email: r.email, expiresAt: r.expires_at } : { valid: false });
      if (m === 'POST') {
        if (req.headers['x-bt'] !== '1') fail(403, 'Request blocked.');
        if (!r) fail(410, 'This reset link has expired or was already used. Ask for a new one.');
        const b = await readJson(req);
        if (!validPassword(b.password)) fail(400, 'Use at least 10 characters for the password.');
        const hash = await hashPassword(b.password);
        // Single use: whoever marks it used first wins (a second request in flight gets "already used").
        if (db.prepare('UPDATE password_resets SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?').run(now(), r.token_hash, now()).changes !== 1) {
          fail(410, 'This reset link has expired or was already used. Ask for a new one.');
        }
        db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, r.user_id);
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(r.user_id); // signed out everywhere else
        db.prepare('DELETE FROM password_resets WHERE user_id = ? AND used_at IS NULL').run(r.user_id);
        dropTemps(r.user_id); // their own password now: a temporary one waiting is done with
        loginLimiter.reset(r.email + '|' + ip(req));
        const how = r.via === 'email' ? 'from an email link' : `with a link from ${r.by_name || 'an owner'}`;
        audit(db, r.user_id, 'reset password', how, r.company_id);
        if (r.via === 'super' || r.role === 'superadmin') audit(db, r.user_id, 'super: reset password', how, r.company_id);
        const user = byId(r.user_id);
        if (user.totp_on) {
          const ticket = newToken();
          tickets.set(sha256(ticket), { userId: user.id, at: Date.now(), tries: 0 });
          return sendJson(res, 200, { needCode: true, ticket });
        }
        return signIn(res, req, user);
      }
    }

    /* ---- owners, all-store managers and super admins switch the store they're working in ---- */
    if (p === '/api/store' && m === 'POST') {
      const u = need(c, req);
      if (!switchesStores(u)) fail(403, 'You work in one store.');
      const b = await readJson(req);
      const st = db.prepare('SELECT * FROM stores WHERE id = ? AND deleted_at IS NULL').get(Number(b.storeId));
      if (!st || (u.role !== 'superadmin' && st.company_id !== u.company_id)) fail(404, 'We couldn’t find that store.');
      db.prepare('UPDATE sessions SET acting_store_id = ?, acting_company_id = CASE WHEN ? THEN ? ELSE acting_company_id END WHERE token_hash = ?')
        .run(st.id, u.role === 'superadmin' ? 1 : 0, st.company_id, sha256(c.token));
      return sendJson(res, 200, { store: storeOut(st) });
    }

    /* ---- Join with a Code (sign-up): code → restaurant → name, email, password. Nov 25 (section 50): no PIN. The same
     *      lookup lists the people who still have to move from a PIN (Set Up Your Sign-In), never anyone with a password. ---- */
    if (parts[1] === 'join' && parts[2] && m === 'GET') {
      if (!codeLimiter.check(ip(req))) fail(429, 'Too many tries. Wait 15 minutes, then try again.');
      const co = staffByCode(parts[2]);
      // Nov 19: from an account's link (miseacademy.app/<account>), the code has to be that account's (server/links.mjs)
      const via = url.searchParams.get('account');
      if (!co || (via && co.slug !== via)) { codeLimiter.record(ip(req)); fail(404, 'We don’t know that code. Check it with your manager.'); }
      // Nov 16: a manager promoted from staff who's still on a PIN (no password yet) is on the list too. Only with a PIN
      // set: a PIN-less name on this list can be claimed by anyone with the code, and that's never a manager.
      const staff = db.prepare(`SELECT id, name, pin_hash, store_id FROM users WHERE company_id = ? AND deleted_at IS NULL AND ${PIN_SIGN_IN} ORDER BY name COLLATE NOCASE`).all(co.id);
      // Nov 12: the brand comes too, so the store and name screens wear the restaurant's own look (the join-code screen
      // before it is Mise's, the platform's front door).
      // Nov 17: each store says its own look too, so the screens after it wear the store picked (Testa Barra, J.Baldwin's).
      const joinStores = storesOf(db, co.id).map((x) => ({ id: x.id, name: x.name, brand: lookOfStore(co, x) }));
      // Nov 22: the paint of any look made in Your Look, so those screens can wear it
      const looks = Object.fromEntries([lookOf(co), ...joinStores.map((x) => x.brand)].filter(isDataLook).map((id) => [id, lookPayload(db, id)?.spec]).filter(([, v]) => v));
      return sendJson(res, 200, { company: co.name, brand: lookOf(co), stores: joinStores, looks, staff: staff.map((s) => ({ id: s.id, name: s.name, storeId: s.store_id, needsPin: !s.pin_hash })) });
    }
    if (p === '/api/join' && m === 'POST') {
      if (req.headers['x-bt'] !== '1') fail(403, 'Request blocked.');
      if (!codeLimiter.check(ip(req))) fail(429, 'Too many tries. Wait 15 minutes, then try again.');
      const b = await readJson(req);
      const co = staffByCode(b.code);
      if (!co) { codeLimiter.record(ip(req)); fail(404, 'We don’t know that code. Check it with your manager.'); }
      const name = str(b.name, 60).replace(/\s+/g, ' ');
      if (name.length < 2) fail(400, 'Add your first and last name.');
      const email = String(b.email || '').trim().toLowerCase();
      if (!validEmail(email)) fail(400, 'Enter a valid email address.');
      if (!validPassword(b.password)) fail(400, 'Use at least 10 characters for the password.');
      if (String(b.password).trim().toLowerCase() === email) fail(400, 'Don’t use your email as your password. Choose something only you know.');
      const stores = storesOf(db, co.id);
      const store = stores.length === 1 ? stores[0] : stores.find((x) => x.id === Number(b.storeId));
      if (!store) fail(400, 'Pick the restaurant you work at.');
      if (db.prepare('SELECT 1 FROM users WHERE email = ? AND deleted_at IS NULL').get(email)) fail(409, 'That email already has an account. Sign in with it instead.');
      // Someone who joined with a PIN joining again would start over and lose their training: send them to move over instead.
      if (db.prepare(`SELECT 1 FROM users WHERE company_id = ? AND name = ? COLLATE NOCASE AND deleted_at IS NULL AND ${PIN_SIGN_IN}`).get(co.id, name)) {
        fail(409, `${name} already joined with a PIN. If that’s you, use Set Up Your Sign-In to keep your training.`);
      }
      // Staff names are one per company (users_staff_name), so managers can tell people apart
      if (db.prepare("SELECT 1 FROM users WHERE company_id = ? AND role = 'staff' AND name = ? COLLATE NOCASE AND deleted_at IS NULL").get(co.id, name)) {
        fail(409, 'Someone with that name already joined. If it’s you, sign in. If not, add your last initial.');
      }
      if (!joinLimiter.check(ip(req))) fail(429, 'Too many new accounts from here. Try again in an hour.');
      joinLimiter.record(ip(req));
      const hash = await hashPassword(b.password);
      db.prepare('UPDATE users SET email = NULL WHERE email = ? AND deleted_at IS NOT NULL').run(email); // an archived person's old email
      const r = db.prepare("INSERT INTO users(company_id,store_id,email,name,role,password_hash,created_at) VALUES (?,?,?,?,'staff',?,?)").run(co.id, store.id, email, name, hash, now());
      audit(db, Number(r.lastInsertRowid), 'joined with the code', `${name} · ${store.name} · ${email}`, co.id);
      return signIn(res, req, byId(Number(r.lastInsertRowid)));
    }
    // Nov 25 (section 50): nobody signs in with a PIN. An old page that still asks gets told where to go.
    if (p === '/api/staff-login' && m === 'POST') fail(410, 'Signing in with a PIN has moved. Use Set Up Your Sign-In once, then sign in with your email and password.');

    /* ---- Set Up Your Sign-In (Nov 25, section 50 row 3): today's PIN people move to email + password, once. ---- */
    // 1. The code and their name (from the list above) and the old PIN one last time. A PIN a manager reset (none set) needs
    //    no PIN: as before, whoever has the code picks it up (a manager's Reset PIN is how someone who forgot it gets back).
    if (p === '/api/set-up/check' && m === 'POST') {
      if (req.headers['x-bt'] !== '1') fail(403, 'Request blocked.');
      const b = await readJson(req);
      if (!codeLimiter.check(ip(req))) fail(429, 'Too many tries. Wait 15 minutes, then try again.');
      const co = staffByCode(b.code);
      if (!co) { codeLimiter.record(ip(req)); fail(404, 'We don’t know that code. Check it with your manager.'); }
      const u = db.prepare(`SELECT * FROM users WHERE id = ? AND company_id = ? AND deleted_at IS NULL AND ${PIN_SIGN_IN}`).get(Number(b.id), co.id);
      if (!u) fail(404, 'We couldn’t find you. Pick your name again, or sign in if you’ve already set up.');
      const key = 'pin|' + u.id;
      if (u.pin_hash) {
        if (!pinLimiter.check(key)) fail(429, 'Too many wrong PINs. Wait 15 minutes, or ask a manager to set you up.');
        if (!pinDayLimiter.check(key)) fail(429, 'Too many wrong PINs today. Ask a manager to set you up.');
        if (!validPin(b.pin)) fail(400, 'Your PIN is 4 to 6 numbers.');
        if (!(await verifyPassword(b.pin, u.pin_hash))) { pinLimiter.record(key); pinDayLimiter.record(key); fail(401, 'That PIN isn’t right.'); }
        pinLimiter.reset(key); pinDayLimiter.reset(key);
      }
      const ticket = newToken();
      for (const [k, v] of setUpTickets) if (v.userId === u.id || Date.now() - v.at > SETUP_MS) setUpTickets.delete(k);
      setUpTickets.set(sha256(ticket), { userId: u.id, at: Date.now() });
      return sendJson(res, 200, { ticket, name: u.name, email: u.email || null });
    }
    // 2. Their email and a password. Then the PIN stops working and they're in.
    if (p === '/api/set-up/save' && m === 'POST') {
      if (req.headers['x-bt'] !== '1') fail(403, 'Request blocked.');
      const b = await readJson(req);
      const key = sha256(String(b.ticket || ''));
      const tk = setUpTickets.get(key);
      if (!tk || Date.now() - tk.at > SETUP_MS) { setUpTickets.delete(key); fail(410, 'That took too long. Pick your name and type your PIN again.'); }
      const u = db.prepare(`SELECT * FROM users WHERE id = ? AND deleted_at IS NULL AND ${PIN_SIGN_IN}`).get(tk.userId);
      if (!u) { setUpTickets.delete(key); fail(410, 'You’re already set up. Sign in with your email and password.'); }
      const email = String(b.email || '').trim().toLowerCase();
      if (!validEmail(email)) fail(400, 'Enter a valid email address.');
      if (db.prepare('SELECT 1 FROM users WHERE email = ? AND id != ? AND deleted_at IS NULL').get(email, u.id)) fail(409, 'That email already has an account. Use a different one, or ask a manager.');
      if (!validPassword(b.password)) fail(400, 'Use at least 10 characters for the password.');
      if (String(b.password).trim().toLowerCase() === email) fail(400, 'Don’t use your email as your password. Choose something only you know.');
      const hash = await hashPassword(b.password);
      db.exec('BEGIN');
      try {
        db.prepare('UPDATE users SET email = NULL WHERE email = ? AND deleted_at IS NOT NULL AND id != ?').run(email, u.id); // an archived person's old email
        // First save wins (a second in flight finds a password already there). The PIN goes: it stops working.
        if (db.prepare('UPDATE users SET email = ?, password_hash = ?, pin_hash = NULL WHERE id = ? AND password_hash IS NULL').run(email, hash, u.id).changes !== 1) {
          db.exec('ROLLBACK'); setUpTickets.delete(key); fail(410, 'You’re already set up. Sign in with your email and password.');
        }
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id); // signed in on their phone with the PIN: that ends
        db.exec('COMMIT');
      } catch (e) { if (db.isTransaction) db.exec('ROLLBACK'); throw e; }
      setUpTickets.delete(key);
      clearPinLimits(u.id);
      audit(db, u.id, 'moved to email sign-in', `${u.name} · ${email}`, u.company_id);
      return signIn(res, req, byId(u.id));
    }
    if (p === '/api/pin' && m === 'POST') {
      const u = need(c, req);
      if (u.role !== 'staff') fail(400, 'Only staff have a PIN.');
      const b = await readJson(req);
      if (!(await verifyPassword(b.current, u.pin_hash))) fail(400, 'Your current PIN isn’t right.');
      if (!validPin(b.next)) fail(400, 'Pick a PIN of 4 to 6 numbers.');
      db.prepare('UPDATE users SET pin_hash = ? WHERE id = ?').run(await hashPassword(b.next), u.id);
      db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(u.id, sha256(c.token));
      audit(db, u.id, 'changed PIN', null, u.company_id);
      return sendJson(res, 200, { ok: true });
    }

    /* ---- invites (owners and managers for a company; super admins for super admins) ---- */
    if (parts[1] === 'invite' && parts[2]) {
      const inv = db.prepare('SELECT i.*, c.name company_name FROM invites i LEFT JOIN companies c ON c.id = i.company_id WHERE token_hash = ? AND used_at IS NULL AND expires_at > ? AND (i.company_id IS NULL OR c.deleted_at IS NULL)').get(sha256(parts[2]), now());
      const storeName = inv?.store_id ? db.prepare('SELECT name FROM stores WHERE id = ?').get(inv.store_id)?.name : null;
      // A promotion (Nov 16) still needs its person: on the team, still staff, in that company.
      const who = inv?.user_id ? db.prepare("SELECT * FROM users WHERE id = ? AND company_id = ? AND role = 'staff' AND deleted_at IS NULL").get(inv.user_id, inv.company_id) : null;
      const ok = inv && (!inv.user_id || who);
      if (m === 'GET') {
        if (!ok) return sendJson(res, 200, { valid: false });
        const co = inv.company_id ? companyRow(inv.company_id) : null;
        const invStore = inv.store_id ? db.prepare('SELECT * FROM stores WHERE id = ? AND deleted_at IS NULL').get(inv.store_id) : null;
        const invBrand = co ? lookOfStore(co, invStore) : 'mise';
        return sendJson(res, 200, { valid: true, email: inv.email, role: inv.role, company: inv.company_name, store: storeName, brand: invBrand, ...(isDataLook(invBrand) && lookPayload(db, invBrand) ? { lookSpec: lookPayload(db, invBrand).spec } : {}),
          teamRole: inv.role === 'superadmin' ? (GIVABLE.includes(inv.super_role) ? inv.super_role : 'manager') : null, promotion: !!who, name: who?.name ?? null });
      }
      if (m === 'POST' && who) {
        if (req.headers['x-bt'] !== '1') fail(403, 'Request blocked.');
        const b = await readJson(req);
        if (!validPassword(b.password)) fail(400, 'Use at least 10 characters for the password.');
        if (db.prepare('SELECT 1 FROM users WHERE email = ? AND id != ? AND deleted_at IS NULL').get(inv.email, who.id)) fail(409, 'Another account uses that email now. Ask your owner for a new link with a different email.');
        const hash = await hashPassword(b.password);
        // Single use: whoever marks it used first wins.
        if (db.prepare('UPDATE invites SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?').run(now(), inv.token_hash, now()).changes !== 1) fail(410, 'This link has expired or was already used. Ask for a new one.');
        db.exec('BEGIN');
        try {
          db.prepare('UPDATE users SET email = NULL WHERE email = ? AND deleted_at IS NOT NULL').run(inv.email); // an archived person's old email
          // Their PIN stays (unused while they're a manager), so Change to Staff puts them back on it.
          db.prepare("UPDATE users SET role = 'manager', email = ?, password_hash = ?, store_id = ? WHERE id = ?").run(inv.email, hash, inv.store_id ?? null, who.id);
          db.prepare('DELETE FROM invites WHERE user_id = ? AND used_at IS NULL').run(who.id);
          db.prepare('DELETE FROM sessions WHERE user_id = ?').run(who.id); // their phone's PIN session ends
          db.exec('COMMIT');
        } catch (e) { db.exec('ROLLBACK'); throw e; }
        clearPinLimits(who.id);
        const by = db.prepare('SELECT name FROM users WHERE id = ?').get(inv.created_by)?.name;
        audit(db, who.id, 'promoted to manager', `${who.name} · ${inv.email}${storeName ? ' · ' + storeName : ' · every store'}${by ? ` · link from ${by}` : ''}`, inv.company_id);
        return signIn(res, req, byId(who.id));
      }
      if (m === 'POST') {
        if (!ok) fail(410, 'This invite has expired or was already used. Ask for a new one.');
        const b = await readJson(req);
        if (!str(b.name, 80)) fail(400, 'Add your name.');
        if (!validPassword(b.password)) fail(400, 'Use at least 10 characters for the password.');
        if (db.prepare('SELECT 1 FROM users WHERE email = ? AND deleted_at IS NULL').get(inv.email)) fail(409, 'That person already has an account.');
        db.prepare('DELETE FROM users WHERE email = ? AND deleted_at IS NOT NULL').run(inv.email);
        // A Mise teammate joins with the role the Owner picked (an invite from before Nov 16 has none: Manager, as they were).
        const superRole = inv.role === 'superadmin' ? (GIVABLE.includes(inv.super_role) ? inv.super_role : 'manager') : null;
        const r = db.prepare('INSERT INTO users(company_id,store_id,email,name,role,password_hash,super_role,created_at) VALUES (?,?,?,?,?,?,?,?)')
          .run(inv.role === 'superadmin' ? null : inv.company_id, inv.role === 'manager' ? inv.store_id ?? null : null, inv.email, str(b.name, 80), inv.role, await hashPassword(b.password), superRole, now());
        db.prepare('UPDATE invites SET used_at = ? WHERE token_hash = ?').run(now(), inv.token_hash);
        if (superRole) audit(db, Number(r.lastInsertRowid), 'super: joined the Mise team', `${inv.email} · ${TEAM_ROLES[superRole]}`, null, superRole);
        else audit(db, Number(r.lastInsertRowid), 'joined', inv.email, inv.company_id);
        return signIn(res, req, byId(Number(r.lastInsertRowid)));
      }
    }
    const makeInvite = (u, email, role, companyId, storeId = null, { superRole = null, userId = null } = {}) => {
      const token = newToken();
      db.prepare('INSERT INTO invites(token_hash,company_id,email,role,created_by,created_at,expires_at,store_id,super_role,user_id) VALUES (?,?,?,?,?,?,?,?,?,?)')
        .run(sha256(token), companyId, email, role, u.id, now(), new Date(Date.now() + INVITE_DAYS * 864e5).toISOString(), storeId, superRole, userId);
      return `/admin/invite/${token}`;
    };

    /* ---- a company's team (owners, managers, staff, join code) ---- */
    if (p === '/api/team' && m === 'GET') {
      const u = needManager(c, req);
      const cid = companyOf(u);
      const co = companyRow(cid);
      if (!co) fail(404, 'We couldn’t find that company.');
      const all = db.prepare("SELECT u.*, c.name company_name FROM users u LEFT JOIN companies c ON c.id = u.company_id WHERE u.company_id = ? AND u.deleted_at IS NULL ORDER BY CASE u.role WHEN 'owner' THEN 0 WHEN 'manager' THEN 1 ELSE 2 END, u.name COLLATE NOCASE").all(cid);
      // A store manager sees their store's people (and the owners); everyone else sees the whole company.
      const people = all.filter((x) => inScope(u, x) || x.role === 'owner');
      const passed = new Map(db.prepare("SELECT device, COUNT(*) n FROM signoffs WHERE company_id = ? AND quiz NOT LIKE '%:invite' GROUP BY device").all(cid).map((r) => [r.device, r.n]));
      // (promotions are the person's own row, not an open invite: Nov 16)
      const invites = db.prepare('SELECT substr(token_hash,1,16) id, email, role, store_id, created_at, expires_at FROM invites WHERE company_id = ? AND used_at IS NULL AND expires_at > ? AND user_id IS NULL ORDER BY created_at DESC').all(cid, now());
      const stores = storesOf(db, cid);
      const storeName = new Map(stores.map((x) => [x.id, x.name]));
      const owners = all.filter((x) => x.role === 'owner').length;
      const changes = roleChanger(u), promotes = promoter(u);
      const temps = activeTemps(db, people.map((x) => x.id)); // Nov 24: "Temporary · until Nov 30" on the row
      return sendJson(res, 200, {
        company: { id: co.id, name: co.name, joinCode: co.join_code, demo: !!co.demo, link: linkOf(co) }, stores: stores.map(storeOut), yourStore: u.store_id ?? null,
        people: people.map((x) => ({ ...personOut(x), storeId: x.store_id ?? null, storeName: x.store_id ? storeName.get(x.store_id) || null : null, signedOff: passed.get('u' + x.id) || 0, canManage: x.id !== u.id && inScope(u, x) && (x.role === 'staff' || u.role === 'owner' || u.role === 'superadmin'),
          // Nov 16: Promote to Manager (staff) and Change to Staff (owners and managers; never yourself or the last owner)
          canPromote: promotes && x.role === 'staff' && inScope(u, x), canDemote: changes && x.role !== 'staff' && x.id !== u.id && !(x.role === 'owner' && owners < 2),
          promotion: x.role === 'staff' ? promotionOut(promotionOf(x.id), (id) => storeName.get(id) || null) : null, temporary: tempOut(temps.get(x.id)) })),
        invites: invites.map((i) => ({ ...i, storeName: i.store_id ? storeName.get(i.store_id) || null : null })), you: u.id, youRole: u.role, canChangeRoles: changes, canPromote: promotes,
      });
    }
    if (p === '/api/team/invite' && m === 'POST') {
      const u = needOwner(c, req);
      const b = await readJson(req);
      const email = String(b.email || '').trim().toLowerCase();
      if (!validEmail(email)) fail(400, 'Enter a valid email address.');
      if (db.prepare('SELECT 1 FROM users WHERE email = ? AND deleted_at IS NULL').get(email)) fail(409, 'That person already has an account.');
      const role = b.role === 'owner' ? 'owner' : 'manager';
      const store = role === 'manager' && b.storeId ? storesOf(db, companyOf(u)).find((x) => x.id === Number(b.storeId)) : null;
      if (role === 'manager' && b.storeId && !store) fail(404, 'We couldn’t find that store.');
      const link = makeInvite(u, email, role, companyOf(u), store?.id ?? null);
      const mail = await mailInvite(u, email, link, role, companyOf(u), store?.id ?? null, '/api/team/invite');
      audit(db, u.id, 'invite', `${email} · ${role}${sentNote(mail)}`, companyOf(u));
      return sendJson(res, 200, { link, email, role, days: INVITE_DAYS, mail });
    }
    if (parts[1] === 'team' && parts[2] === 'invites' && parts[3] && m === 'DELETE') {
      const u = needOwner(c, req);
      db.prepare('DELETE FROM invites WHERE substr(token_hash,1,16) = ? AND company_id = ? AND used_at IS NULL').run(parts[3], companyOf(u));
      audit(db, u.id, 'cancel invite', parts[3], companyOf(u));
      return sendJson(res, 200, { ok: true });
    }
    if (p === '/api/team/join-code' && m === 'POST') {
      const u = needManager(c, req);
      const code = setJoinCode(db, companyOf(u));
      audit(db, u.id, 'new join code', null, companyOf(u));
      return sendJson(res, 200, { joinCode: code });
    }
    /* ---- stores: owners add and rename their own (Nov 16) ---- */
    if (parts[1] === 'team' && parts[2] === 'stores') {
      const u = need(c, req);
      if (!storeKeeper(u)) fail(403, 'Only an owner can add or rename stores.');
      const cid = companyOf(u);
      const co = companyRow(cid);
      if (!co) fail(404, 'We couldn’t find that company.');
      if (co.internal) fail(400, 'Mise Academy (HQ) is Mise’s own company: it keeps one store.');
      const cap = storeCap(co);
      if (!parts[3] && m === 'GET') {
        const count = (sql, id) => db.prepare(sql).get(id).n;
        const stores = storesOf(db, cid).map((x) => ({ ...storeOut(x), createdAt: x.created_at,
          staff: count("SELECT COUNT(*) n FROM users WHERE store_id = ? AND role = 'staff' AND deleted_at IS NULL", x.id),
          managers: count("SELECT COUNT(*) n FROM users WHERE store_id = ? AND role = 'manager' AND deleted_at IS NULL", x.id) }));
        return sendJson(res, 200, { company: co.name, demo: !!co.demo, stores, cap, canAdd: stores.length < cap || u.role === 'superadmin' });
      }
      if (!parts[3] && m === 'POST') {
        const b = await readJson(req);
        const name = str(b.name, 80).replace(/\s+/g, ' ');
        if (name.length < 2) fail(400, 'Add the store’s name.');
        if (sameName(cid, name)) fail(409, `There’s already a store called ${name}.`);
        const n = storesOf(db, cid).length;
        // The Mise team can go past the cap for a customer who needs more (not in a demo)
        if (n >= cap && !(u.role === 'superadmin' && !co.demo)) {
          fail(400, co.demo ? `This demo can have up to ${cap} stores. A real account can have ${STORE_CAP}.` : `${co.name} has ${n} stores, the most one account can add. Contact Mise support for more.`);
        }
        const id = addStore(db, cid, name);
        audit(db, u.id, 'add store', name, cid, teamRole(u));
        return sendJson(res, 200, { store: storeOut(db.prepare('SELECT * FROM stores WHERE id = ?').get(id)) });
      }
      if (/^\d+$/.test(parts[3] || '') && !parts[4] && m === 'PATCH') {
        const st = db.prepare('SELECT * FROM stores WHERE id = ? AND company_id = ? AND deleted_at IS NULL').get(Number(parts[3]), cid);
        if (!st) fail(404, 'We couldn’t find that store.');
        const b = await readJson(req);
        const name = str(b.name, 80).replace(/\s+/g, ' ');
        if (name.length < 2) fail(400, 'Add the store’s name.');
        if (name === st.name) return sendJson(res, 200, { store: storeOut(st) });
        if (sameName(cid, name, st.id)) fail(409, `There’s already a store called ${name}.`);
        db.prepare('UPDATE stores SET name = ? WHERE id = ?').run(name, st.id);
        audit(db, u.id, 'rename store', `${st.name} → ${name}`, cid, teamRole(u));
        return sendJson(res, 200, { store: storeOut({ ...st, name }) });
      }
      fail(404, 'Not found.');
    }
    if (parts[1] === 'team' && /^\d+$/.test(parts[2] || '')) {
      const u = needManager(c, req);
      const cid = companyOf(u);
      const t = db.prepare('SELECT * FROM users WHERE id = ? AND company_id = ? AND deleted_at IS NULL').get(Number(parts[2]), cid);
      if (!t || !inScope(u, t)) fail(404, 'We couldn’t find that person.');
      // Owners (and super admins working in the company) make reset links for owners and managers. Managers can't:
      // like invites, role changes and removing people, owners and managers are an owner's call.
      if (parts[3] === 'reset-password' && m === 'POST') {
        if (u.role !== 'owner' && u.role !== 'superadmin') fail(403, 'Only an owner can make a reset link.');
        resettable(t, u);
        const r = makeReset(t, u, u.role === 'superadmin' ? 'super' : 'owner');
        audit(db, u.id, 'reset link', `${t.name} · ${t.email}`, cid);
        return sendJson(res, 200, resetOut(t, r));
      }
      /* ---- Set Temporary Password, Cancel Temporary (Nov 24). The same people who can reset that person: an owner's
       * (or the Mise team's, working in the company) for owners and managers, like Reset Password; any manager's for the
       * staff they manage, like Reset PIN. ---- */
      if (parts[3] === 'temporary' && (m === 'POST' || m === 'DELETE')) {
        if (t.role !== 'staff') { if (u.role !== 'owner' && u.role !== 'superadmin') fail(403, 'Only an owner can set a temporary password for an owner or manager.'); resettable(t, u); }
        if (m === 'DELETE') {
          cancelTemp(t, u);
          audit(db, u.id, 'cancel temporary password', t.name, cid, teamRole(u));
          return sendJson(res, 200, { ok: true, name: t.name });
        }
        const r = await setTemp(t, u, await readJson(req));
        audit(db, u.id, 'set temporary password', `${t.name} · ${r.email} · until ${r.until}`, cid, teamRole(u));
        return sendJson(res, 200, r);
      }
      /* ---- Promote to Manager / Change to Staff (Nov 16) ---- */
      if (parts[3] === 'promote' && m === 'DELETE') {
        // Promotion links made before Nov 16's change stay valid until they expire; an owner can still cancel one.
        if (!roleChanger(u)) fail(403, 'Only an owner can cancel a promotion link.');
        const n = db.prepare('DELETE FROM invites WHERE user_id = ? AND used_at IS NULL').run(t.id).changes;
        if (!n) fail(404, 'There’s no promotion waiting for them.');
        audit(db, u.id, 'cancel promotion', t.name, cid, teamRole(u));
        return sendJson(res, 200, { ok: true });
      }
      /* Promote to Manager (Nov 16, second pass). Straight away, no link and no email: the role changes on the person's own
       * row, so they keep their training, scores, certificates and chat, keep signing in the way they do (their PIN), and
       * their next request sees the new access. Owners promote anyone to any store or every store; a manager promotes the
       * staff they manage, to manager of their own store (an all-store manager: any store or every store). */
      if (parts[3] === 'promote' && m === 'POST') {
        if (!promoter(u)) fail(403, 'Only an owner or a manager can promote someone to manager.');
        if (t.role !== 'staff') fail(400, `${t.name} is already ${t.role === 'owner' ? 'an owner' : 'a manager'}.`);
        const b = await readJson(req);
        const stores = storesOf(db, cid);
        // Which store they'll manage: one store, or every store (null), like a manager invite. Default: the one they work at.
        const st = b.storeId === null ? null : stores.find((x) => x.id === Number(b.storeId ?? t.store_id)) || null;
        if (b.storeId != null && !st) fail(404, 'We couldn’t find that store.');
        if (u.role === 'manager' && u.store_id && (!st || st.id !== u.store_id)) {
          fail(403, st ? 'You can make them a manager of your own store only.' : 'Only an owner can make someone a manager of every store.');
        }
        const where = st ? st.name : 'every store';
        db.exec('BEGIN');
        try {
          db.prepare("UPDATE users SET role = 'manager', store_id = ? WHERE id = ? AND role = 'staff'").run(st?.id ?? null, t.id);
          db.prepare('DELETE FROM invites WHERE user_id = ? AND used_at IS NULL').run(t.id); // an older promotion link is done with
          if (companyRow(cid)?.demo) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(t.id); // (demo people are made up)
          db.exec('COMMIT');
        } catch (e) { db.exec('ROLLBACK'); throw e; }
        audit(db, u.id, 'promote to manager', `${t.name} · ${where}${companyRow(cid)?.demo ? ' (demo)' : ''}`, cid, teamRole(u));
        return sendJson(res, 200, { ok: true, instant: true, name: t.name, storeName: st?.name ?? null });
      }
      if (parts[3] === 'demote' && m === 'POST') {
        if (!roleChanger(u)) fail(403, 'Only an owner can change someone’s role.');
        if (t.id === u.id) fail(400, 'Ask another owner to change your role.');
        if (t.role === 'staff') fail(400, `${t.name} is already staff.`);
        if (t.role === 'owner' && db.prepare("SELECT COUNT(*) n FROM users WHERE company_id = ? AND role = 'owner' AND deleted_at IS NULL").get(cid).n < 2) fail(400, 'Every company keeps at least one owner. Make someone else an owner first.');
        const b = await readJson(req);
        const stores = storesOf(db, cid);
        // Staff work at one store: the one picked, else the one they managed, else the one you're working in.
        const st = stores.find((x) => x.id === Number(b.storeId)) || stores.find((x) => x.id === t.store_id) || storeOf(db, u) || stores[0];
        if (!st) fail(400, 'Add a store first.');
        if (db.prepare("SELECT 1 FROM users WHERE company_id = ? AND role = 'staff' AND name = ? COLLATE NOCASE AND deleted_at IS NULL AND id != ?").get(cid, t.name, t.id)) {
          fail(409, `Someone on the staff is already called ${t.name}. Rename one of them first.`);
        }
        db.exec('BEGIN');
        try {
          // Nov 25 (section 50): everyone signs in with email and password, staff too, so they keep theirs (and two-step,
          // if it's on). Until then they went back to a PIN. A manager still on a PIN (promoted from staff) stays on it, and
          // moves over with Set Up Your Sign-In like any PIN person.
          db.prepare("UPDATE users SET role = 'staff', store_id = ? WHERE id = ?").run(st.id, t.id);
          db.prepare('DELETE FROM sessions WHERE user_id = ?').run(t.id);
          db.prepare('DELETE FROM password_resets WHERE user_id = ? AND used_at IS NULL').run(t.id);
          db.prepare('DELETE FROM invites WHERE user_id = ? AND used_at IS NULL').run(t.id);
          db.exec('COMMIT');
        } catch (e) { db.exec('ROLLBACK'); throw e; }
        clearPinLimits(t.id);
        audit(db, u.id, 'change to staff', `${t.name} · ${st.name}${t.password_hash ? '' : ' · sets up email sign-in next time'}`, cid, teamRole(u));
        return sendJson(res, 200, { ok: true, name: t.name, storeName: st.name, hasPin: !!t.pin_hash, emailSignIn: !!t.password_hash });
      }
      if (parts[3] === 'reset-pin' && m === 'POST') {
        if (t.role !== 'staff') fail(400, 'Only staff have a PIN.');
        if (t.password_hash) fail(400, `${t.name.split(' ')[0]} signs in with email now. Use Set Temporary Password instead.`); // Nov 25
        db.prepare('UPDATE users SET pin_hash = NULL WHERE id = ?').run(t.id);
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(t.id);
        clearPinLimits(t.id);
        audit(db, u.id, 'reset PIN', t.name, cid);
        return sendJson(res, 200, { ok: true });
      }
      if (m === 'PATCH') {
        const b = await readJson(req);
        if (b.role !== undefined) {
          if (u.role !== 'owner' && u.role !== 'superadmin') fail(403, 'Only an owner can change roles.');
          if (t.role === 'staff' || !['owner', 'manager'].includes(b.role)) fail(400, 'Owners and managers can switch between those two roles.');
          if (t.id === u.id) fail(400, 'Ask another owner to change your role.');
          db.prepare("UPDATE users SET role = ?, store_id = CASE WHEN ? = 'owner' THEN NULL ELSE store_id END WHERE id = ?").run(b.role, b.role, t.id);
          audit(db, u.id, 'change role', `${t.name} → ${b.role}`, cid);
        }
        if (b.storeId !== undefined) {
          if (!switchesStores(u)) fail(403, 'Only an owner or an all-store manager can move people between stores.');
          if (t.role === 'owner') fail(400, 'Owners oversee every store.');
          const st = b.storeId === null ? null : storesOf(db, cid).find((x) => x.id === Number(b.storeId));
          if (b.storeId !== null && !st) fail(404, 'We couldn’t find that store.');
          if (t.role === 'staff' && !st) fail(400, 'Staff work at one store. Pick it.');
          if (t.role === 'manager' && u.role !== 'owner' && u.role !== 'superadmin') fail(403, 'Only an owner can change a manager’s stores.');
          db.prepare('UPDATE users SET store_id = ? WHERE id = ?').run(st?.id ?? null, t.id);
          db.prepare('DELETE FROM sessions WHERE user_id = ?').run(t.id);
          audit(db, u.id, 'move store', `${t.name} → ${st?.name || 'every store'}`, cid);
        }
        if (b.name !== undefined && t.role === 'staff') {
          const name = str(b.name, 60);
          if (name.length < 2) fail(400, 'Add a name.');
          try { db.prepare('UPDATE users SET name = ? WHERE id = ?').run(name, t.id); } catch { fail(409, 'Someone on the team already has that name.'); }
          audit(db, u.id, 'rename', `${t.name} → ${name}`, cid);
        }
        return sendJson(res, 200, { ok: true });
      }
      if (m === 'DELETE') {
        if (t.id === u.id) fail(400, 'You can’t remove your own account.');
        if (t.role !== 'staff' && u.role !== 'owner' && u.role !== 'superadmin') fail(403, 'Only an owner can remove an owner or manager.');
        if (t.role === 'owner' && db.prepare("SELECT COUNT(*) n FROM users WHERE company_id = ? AND role = 'owner' AND deleted_at IS NULL").get(cid).n < 2) fail(400, 'Every company keeps at least one owner. Make someone else an owner first.');
        db.prepare('UPDATE users SET deleted_at = ? WHERE id = ?').run(now(), t.id);
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(t.id);
        dropTemps(t.id, u.id);
        audit(db, u.id, 'remove person', t.name, cid);
        return sendJson(res, 200, { ok: true });
      }
    }

    /* ---- two-step sign-in (required for super admins, optional for owners and managers) ---- */
    if (p === '/api/2fa/start' && m === 'POST') {
      const u = need(c, req);
      if (u.role === 'staff') fail(400, 'Staff sign in with a PIN.');
      if (u.totp_on) fail(409, 'Two-step sign-in is already on.');
      const secret = newTotpSecret();
      db.prepare('UPDATE users SET totp_secret = ? WHERE id = ?').run(secret, u.id);
      const url = otpauthUrl(secret, u.email);
      const qr = (await import('qrcode')).default;
      const svg = await qr.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
      return sendJson(res, 200, { secret, url, qr: svg });
    }
    if (p === '/api/2fa/enable' && m === 'POST') {
      const u = need(c, req);
      const b = await readJson(req);
      const fresh = byId(u.id);
      if (!verifyTotp(fresh.totp_secret, b.code)) fail(400, 'That code isn’t right. Type the 6 numbers your authenticator app shows now.');
      db.prepare('UPDATE users SET totp_on = 1 WHERE id = ?').run(u.id);
      db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(u.id, sha256(c.token));
      audit(db, u.id, u.role === 'superadmin' ? 'super: two-step on' : 'two-step on', null, u.company_id);
      return sendJson(res, 200, { ok: true });
    }
    if (p === '/api/2fa/disable' && m === 'POST') {
      const u = need(c, req);
      if (u.role === 'superadmin') fail(400, 'Super admins always use two-step sign-in.');
      const b = await readJson(req);
      if (!(await verifyPassword(b.password, u.password_hash))) fail(400, 'Your password isn’t right.');
      db.prepare('UPDATE users SET totp_on = 0, totp_secret = NULL WHERE id = ?').run(u.id);
      audit(db, u.id, 'two-step off', null, u.company_id);
      return sendJson(res, 200, { ok: true });
    }

    /* ---- support: back from "sign in as" ---- */
    if (p === '/api/super/return' && m === 'POST') {
      const u = need(c, req);
      if (!u.impersonator_id) fail(400, 'You’re signed in as yourself.');
      const sup = byId(u.impersonator_id);
      endSession(db, c.token);
      if (!sup || sup.deleted_at || sup.role !== 'superadmin') return sendJson(res, 200, { ok: true }, { 'Set-Cookie': sessionCookies('', { clear: true, secure: isSecure(req) }) });
      superLog(sup, 'back from signing in as', u.name, u.company_id);
      return signIn(res, req, sup, { acting: u.company_id });
    }

    /* ---- super admin ---- */
    if (parts[1] !== 'super') return false;
    const s = needSuper(c, req);
    // Nov 16: every route checks the teammate's role (server/miseteam.mjs), not just the screens.
    const may = (action, msg = `Your Mise team role (${TEAM_ROLES[teamRole(s)]}) can’t do that. Ask the owner.`) => { if (!teamCan(s, action)) fail(403, msg); };
    may('view');
    if (p === '/api/super/overview' && m === 'GET') {
      const companies = db.prepare(`SELECT c.*,
          (SELECT COUNT(*) FROM users u WHERE u.company_id = c.id AND u.deleted_at IS NULL AND u.role IN ('owner','manager')) leads,
          (SELECT COUNT(*) FROM users u WHERE u.company_id = c.id AND u.deleted_at IS NULL AND u.role = 'staff') staff,
          (SELECT MAX(last_seen_at) FROM users u WHERE u.company_id = c.id) last_seen
        FROM companies c WHERE c.demo = 0 ORDER BY c.internal DESC, c.deleted_at IS NOT NULL, c.name`).all(); // HQ first (Nov 16)
      // Nov 17 (Tommy: "we have so many duplicate companies"): real companies only. Each visitor's demo copy is a company
      // too (a Baldwin demo copy is even called Baldwin Restaurant Group), so the demos come as one row each (`demos`,
      // the same groups as the HQ home), never one per copy, and never counted as customers.
      const admins = db.prepare("SELECT u.*, NULL company_name FROM users u WHERE role = 'superadmin' ORDER BY super_primary DESC, CASE super_role WHEN 'manager' THEN 0 ELSE 1 END, name").all();
      const team = admins.filter((a) => !a.deleted_at);
      // The Owner sees the team's open invites (and can cancel them).
      const teamInvites = teamCan(s, 'team') ? db.prepare("SELECT substr(token_hash,1,16) id, email, super_role, created_at, expires_at FROM invites WHERE role = 'superadmin' AND used_at IS NULL AND expires_at > ? ORDER BY created_at DESC").all(now())
        .map((i) => ({ id: i.id, email: i.email, teamRole: GIVABLE.includes(i.super_role) ? i.super_role : 'manager', createdAt: i.created_at, expiresAt: i.expires_at })) : [];
      return sendJson(res, 200, {
        // Mise Academy (HQ)'s people are the Mise team (they have no company row of their own)
        companies: companies.map((x) => ({ id: x.id, name: x.name, slug: x.slug, link: linkOf(x), joinCode: x.join_code, createdAt: x.created_at, deletedAt: x.deleted_at, signedUpAt: x.signed_up_at || null, // Nov 25: Start Your Restaurant
           leads: x.internal ? team.length : x.leads, staff: x.staff,
          lastSeenAt: x.internal ? team.reduce((a, t) => (t.last_seen_at && t.last_seen_at > (a || '') ? t.last_seen_at : a), null) : x.last_seen,
          demo: !!x.demo, hq: !!x.internal, state: x.state || null, plan: PLANS[x.plan] ? x.plan : DEFAULT_PLAN, look: x.brand || DEFAULT_LOOK, drawnIn: lookOf(x), looks: looksFor(x, ownLooks(x.id)),
          // Nov 17: each store's own look (null = the company's) and the look it's drawn in
          storeLooks: storeLooksAllowed(x),
          stores: storesOf(db, x.id).map((st) => ({ ...storeOut(st), look: st.look || null, drawnIn: lookOfStore(x, st), staff: db.prepare("SELECT COUNT(*) n FROM users WHERE store_id = ? AND role = 'staff' AND deleted_at IS NULL").get(st.id).n })) })),
        demos: demoGroups(db).map((d) => ({ kind: d.kind, name: d.name, note: d.note, path: d.path, lookName: (lookInfo(d.brand) || LOOKS[DEFAULT_LOOK]).name, open: d.open, lastActiveAt: d.lastActiveAt })),
        admins: admins.map(personOut), teamInvites, you: s.id, youPrimary: !!s.super_primary, youRole: teamRole(s), can: teamCans(s), workingIn: companyOf(s),
        teamRoles: Object.entries(TEAM_ROLES).map(([id, name]) => ({ id, name, givable: GIVABLE.includes(id) })),
        plans: Object.values(PLANS).map((x) => ({ id: x.id, name: x.name, customLook: x.customLook })),
      });
    }
    if (p === '/api/super/companies' && m === 'POST') {
      may('addCompany');
      const b = await readJson(req);
      const name = str(b.name, 80);
      if (name.length < 2) fail(400, 'Add the company’s name.');
      // Nov 19: the slug is the account's link (miseacademy.app/<slug>), so it can never be an app address (server/links.mjs)
      const slug = accountSlug(db, name);
      // Nov 16: every new company starts on the Foundation plan in the Mise look (the live table's own default look is
      // still The Baldwin's, from Nov 11, so it's named here).
      const r = db.prepare('INSERT INTO companies(name, slug, created_at, brand, plan) VALUES (?,?,?,?,?)').run(name, slug, now(), DEFAULT_LOOK, DEFAULT_PLAN);
      const id = Number(r.lastInsertRowid);
      setJoinCode(db, id);
      const storeNames = (Array.isArray(b.stores) ? b.stores : []).map((x) => str(x, 80)).filter((x) => x.length > 1).slice(0, 20);
      for (const n of storeNames.length ? storeNames : [name]) addStore(db, id, n);
      let link = null;
      const email = String(b.ownerEmail || '').trim().toLowerCase();
      if (email) {
        if (!validEmail(email)) fail(400, 'Enter a valid email for the owner.');
        if (db.prepare('SELECT 1 FROM users WHERE email = ? AND deleted_at IS NULL').get(email)) fail(409, 'That email already has an account.');
        link = makeInvite(s, email, 'owner', id);
      }
      const mail = link ? await mailInvite(s, email, link, 'owner', id, null, '/api/super/companies') : null;
      superLog(s, 'add company', name + (email ? ` · owner invite to ${email}${sentNote(mail)}` : ''), id);
      return sendJson(res, 200, { id, link, email: email || null, days: INVITE_DAYS, mail });
    }
    if (parts[2] === 'companies' && /^\d+$/.test(parts[3] || '')) {
      const co = db.prepare('SELECT * FROM companies WHERE id = ?').get(Number(parts[3]));
      if (!co) fail(404, 'We couldn’t find that company.');
      // Nov 17: a store's own look (Super Admin → Companies, each store's Look). Custom Brand only; null = the company's.
      if (parts[4] === 'stores' && /^\d+$/.test(parts[5] || '') && m === 'PATCH') {
        may('planLook');
        const st = db.prepare('SELECT * FROM stores WHERE id = ? AND company_id = ? AND deleted_at IS NULL').get(Number(parts[5]), co.id);
        if (!st) fail(404, 'We couldn’t find that store.');
        if (co.demo) fail(400, 'A demo copy keeps the look it was made with.');
        if (co.internal) fail(400, 'Mise Academy (HQ) is Mise’s own company: it stays on Mise’s look.');
        if (!storeLooksAllowed(co)) fail(400, `A store’s own look comes with the ${PLANS['custom-brand'].name} plan.`);
        const b = await readJson(req);
        const look = b.look === null || b.look === '' || b.look === undefined ? null : String(b.look);
        if (look && (!lookInfo(look) || !lookAllowed(co, look))) fail(400, 'That look isn’t made for this company.');
        db.prepare('UPDATE stores SET look = ? WHERE id = ?').run(look, st.id);
        superLog(s, 'store look', `${co.name} · ${st.name} · ${look ? lookInfo(look).name : 'Same as company (' + (lookInfo(lookOf(co)) || LOOKS.mise).name + ')'}`, co.id);
        return sendJson(res, 200, { ok: true, look, drawnIn: lookOfStore(co, { ...st, look }) });
      }
      if (m === 'PATCH' && !parts[4]) {
        const b = await readJson(req);
        may(b.plan !== undefined || b.look !== undefined ? 'planLook' : 'editCompany');
        // Nov 16: plan and look (Super Admin → Companies). A custom look needs the Custom Brand plan and has to be made for
        // this company; moving back to Foundation puts the company in the Mise look.
        if (b.plan !== undefined || b.look !== undefined) {
          if (co.demo) fail(400, 'A demo copy keeps the look it was made with.');
          if (co.internal) fail(400, 'Mise Academy (HQ) is Mise’s own company: it stays on Mise’s look.');
          const plan = b.plan === undefined ? (PLANS[co.plan] ? co.plan : DEFAULT_PLAN) : String(b.plan);
          if (!PLANS[plan]) fail(400, 'Pick a plan.');
          let look = b.look === undefined ? co.brand || DEFAULT_LOOK : String(b.look);
          if (!lookInfo(look) || !lookAllowed(co, look)) fail(400, 'That look isn’t made for this company.');
          if (!PLANS[plan].customLook && lookInfo(look).custom) {
            if (b.look !== undefined) fail(400, `A custom look comes with the ${PLANS['custom-brand'].name} plan.`);
            look = DEFAULT_LOOK;
          }
          db.prepare('UPDATE companies SET plan = ?, brand = ? WHERE id = ?').run(plan, look, co.id);
          superLog(s, 'plan and look', `${co.name} · ${PLANS[plan].name} · ${lookInfo(look).name}`, co.id);
          return sendJson(res, 200, { ok: true, plan, look, drawnIn: lookOf({ ...co, plan, brand: look }) });
        }
        // Nov 21: the company's US state (the lessons written from Michigan law say "Example: Michigan law" outside Michigan)
        if (b.state !== undefined) {
          if (co.internal) fail(400, 'Mise Academy (HQ) has no restaurant state.');
          const state = b.state === null || b.state === '' ? null : stateName(b.state);
          if (b.state && !state) fail(400, 'Type a US state, like Ohio.');
          db.prepare('UPDATE companies SET state = ? WHERE id = ?').run(state, co.id); forgetState();
          superLog(s, 'company state', `${co.name} · ${state || 'not set'}`, co.id);
          return sendJson(res, 200, { ok: true, state });
        }
        const name = str(b.name, 80);
        if (name.length < 2) fail(400, 'Add the company’s name.');
        db.prepare('UPDATE companies SET name = ? WHERE id = ?').run(name, co.id);
        superLog(s, 'rename company', `${co.name} → ${name}`, co.id);
        return sendJson(res, 200, { ok: true });
      }
      if (parts[4] === 'join-code' && m === 'POST') {
        may('editCompany');
        if (co.internal) fail(400, 'Nobody joins Mise Academy (HQ) as staff.');
        const code = setJoinCode(db, co.id);
        superLog(s, 'new join code', co.name, co.id);
        return sendJson(res, 200, { joinCode: code });
      }
      if (parts[4] === 'owner-invite' && m === 'POST') {
        may('inviteOwner');
        if (co.internal) fail(400, 'Mise Academy (HQ) is Mise’s own company: add teammates on Mise Team.');
        if (co.deleted_at) fail(400, 'Restore the company first.');
        const b = await readJson(req);
        const email = String(b.email || '').trim().toLowerCase();
        if (!validEmail(email)) fail(400, 'Enter a valid email address.');
        if (db.prepare('SELECT 1 FROM users WHERE email = ? AND deleted_at IS NULL').get(email)) fail(409, 'That email already has an account.');
        const role = b.role === 'manager' ? 'manager' : 'owner';
        const link = makeInvite(s, email, role, co.id);
        const mail = await mailInvite(s, email, link, role, co.id, null, '/api/super/owner-invite');
        superLog(s, 'invite', `${email} → ${co.name}${sentNote(mail)}`, co.id);
        return sendJson(res, 200, { link, email, days: INVITE_DAYS, mail });
      }
      if (parts[4] === 'stores' && m === 'POST') {
        may('editCompany');
        const b = await readJson(req);
        const n = str(b.name, 80);
        if (n.length < 2) fail(400, 'Add the store’s name.');
        const sid = addStore(db, co.id, n);
        superLog(s, 'add store', `${co.name} · ${n}`, co.id);
        return sendJson(res, 200, { id: sid });
      }
      if (parts[4] === 'restore' && m === 'POST') { may('editCompany'); db.prepare('UPDATE companies SET deleted_at = NULL WHERE id = ?').run(co.id); superLog(s, 'restore company', co.name, co.id); return sendJson(res, 200, { ok: true }); }
      if (m === 'DELETE') {
        may('deleteCompany', 'Only the owner deletes a company.');
        if (co.internal) fail(400, 'Mise Academy (HQ) is Mise’s own company and can’t be deleted.');
        const b = await readJson(req);
        if (str(b.confirm, 80) !== co.name) fail(400, `Type the company’s name (${co.name}) to delete it.`);
        db.prepare('UPDATE companies SET deleted_at = ? WHERE id = ?').run(now(), co.id);
        db.prepare('DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE company_id = ?)').run(co.id);
        superLog(s, 'delete company (30 days to restore)', co.name, co.id);
        return sendJson(res, 200, { ok: true });
      }
    }
    if (parts[2] === 'stores' && /^\d+$/.test(parts[3] || '') && m === 'PATCH') {
      may('editCompany');
      const st = db.prepare('SELECT * FROM stores WHERE id = ?').get(Number(parts[3]));
      if (!st) fail(404, 'We couldn’t find that store.');
      const b = await readJson(req);
      if (b.name !== undefined) { const n = str(b.name, 80); if (n.length < 2) fail(400, 'Add the store’s name.'); db.prepare('UPDATE stores SET name = ? WHERE id = ?').run(n, st.id); }
      // A store's book opens when its own content is built (the content isn't split by store yet), so there's no switch for it here.
      superLog(s, 'edit store', `${st.name}${b.name ? ` → ${b.name}` : ''}`, st.company_id);
      return sendJson(res, 200, { ok: true });
    }
    if (p === '/api/super/act' && m === 'POST') {
      may('work');
      const b = await readJson(req);
      const co = companyRow(Number(b.companyId));
      if (!co) fail(404, 'We couldn’t find that company.');
      if (co.demo) fail(400, 'That’s a demo copy. Open the demo instead.'); // Nov 17: demo copies aren't companies to work in
      db.prepare('UPDATE sessions SET acting_company_id = ?, acting_store_id = NULL WHERE token_hash = ?').run(co.id, sha256(c.token));
      superLog(s, 'work in company', co.name, co.id);
      return sendJson(res, 200, { ok: true, workingIn: co.id, workingInName: co.name });
    }
    if (p === '/api/super/users' && m === 'GET') {
      const cid = url.searchParams.get('company');
      const q = `%${str(url.searchParams.get('q'), 60)}%`;
      // Mise Academy (HQ)'s people are the Mise team (Nov 16). Nov 17: never the made-up people in demo copies.
      const hq = cid && Number(cid) === hqId();
      const rows = db.prepare(`SELECT u.*, c.name company_name FROM users u LEFT JOIN companies c ON c.id = u.company_id
        WHERE (? = '' OR u.company_id = ? OR (? AND u.role = 'superadmin')) AND (u.name LIKE ? OR IFNULL(u.email,'') LIKE ?)
          AND IFNULL(c.demo, 0) = 0 ORDER BY u.deleted_at IS NOT NULL, c.name, u.name LIMIT 500`)
        .all(cid || '', Number(cid) || 0, hq ? 1 : 0, q, q);
      const temps = activeTemps(db, rows.map((x) => x.id)); // Nov 24: "Temporary · until Nov 30"
      return sendJson(res, 200, { users: rows.map((x) => ({ ...personOut(x), temporary: tempOut(temps.get(x.id)) })) });
    }
    if (parts[2] === 'users' && /^\d+$/.test(parts[3] || '')) {
      const t = byId(Number(parts[3]));
      if (!t) fail(404, 'We couldn’t find that person.');
      const protectedSuper = t.role === 'superadmin' && (t.super_primary || !s.super_primary) && t.id !== s.id;
      // Teammates are the Owner's (Nov 16); everyone else is an editPerson / removePerson action.
      const mayPerson = (action) => (t.role === 'superadmin' && t.id !== s.id ? may('team', 'Only the owner changes the Mise team.') : may(action));
      if (m === 'PATCH') {
        if (protectedSuper) fail(403, 'Only the owner can change another teammate.');
        const b = await readJson(req);
        const changes = [];
        // A teammate's role: Manager or Support (Nov 16). Only the Owner; never the Owner's own.
        if (b.teamRole !== undefined) {
          may('team', 'Only the owner changes the Mise team.');
          if (t.role !== 'superadmin' || t.super_primary) fail(400, 'Only Mise teammates (not the owner) have a role to change.');
          if (!GIVABLE.includes(b.teamRole)) fail(400, 'Pick Manager or Support.');
          db.prepare('UPDATE users SET super_role = ? WHERE id = ?').run(b.teamRole, t.id);
          db.prepare('DELETE FROM sessions WHERE user_id = ?').run(t.id);
          superLog(s, 'change team role', `${t.name}: ${TEAM_ROLES[teamRole(t)]} → ${TEAM_ROLES[b.teamRole]}`);
          return sendJson(res, 200, { ok: true });
        }
        if (t.id !== s.id) mayPerson('editPerson');
        if (b.name !== undefined) { const n = str(b.name, 80); if (n.length < 2) fail(400, 'Add a name.'); db.prepare('UPDATE users SET name = ? WHERE id = ?').run(n, t.id); changes.push(`name → ${n}`); }
        if (b.email !== undefined && (b.email || t.role !== 'staff')) { // Nov 25: staff sign in with email too
          const e = String(b.email || '').trim().toLowerCase();
          if (!validEmail(e)) fail(400, 'Enter a valid email address.');
          if (db.prepare('SELECT 1 FROM users WHERE email = ? AND id != ?').get(e, t.id)) fail(409, 'Another account uses that email.');
          db.prepare('UPDATE users SET email = ? WHERE id = ?').run(e, t.id); changes.push(`email → ${e}`);
        }
        if (b.role !== undefined && t.role !== 'superadmin') {
          if (!['owner', 'manager', 'staff'].includes(b.role)) fail(400, 'Pick owner, manager or staff.');
          if (b.role !== 'staff' && !t.email && !b.email) fail(400, 'Owners and managers need an email to sign in.');
          // Nov 25 (section 50): changed to staff, they keep their email and password (staff sign in with email too)
          db.prepare('UPDATE users SET role = ? WHERE id = ?').run(b.role, t.id); changes.push(`role → ${b.role}`);
        }
        if (b.companyId !== undefined && t.role !== 'superadmin') {
          const co = companyRow(Number(b.companyId)); if (!co) fail(404, 'We couldn’t find that company.');
          if (co.demo) fail(400, 'That’s a demo copy. Pick a real company.');
          db.prepare('UPDATE users SET company_id = ? WHERE id = ?').run(co.id, t.id); changes.push(`company → ${co.name}`);
        }
        // Keep the store right for the new role or company: staff need one, owners have none.
        const after = byId(t.id);
        if (after.role === 'owner') db.prepare('UPDATE users SET store_id = NULL WHERE id = ?').run(t.id);
        else if (after.company_id && (!after.store_id || !storesOf(db, after.company_id).some((x) => x.id === after.store_id))) {
          db.prepare('UPDATE users SET store_id = ? WHERE id = ?').run(after.role === 'staff' ? storesOf(db, after.company_id)[0]?.id ?? null : null, t.id);
        }
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(t.id);
        superLog(s, 'edit person', `${t.name}: ${changes.join(', ') || 'no change'}`, t.company_id);
        return sendJson(res, 200, { ok: true });
      }
      if (parts[4] === 'restore' && m === 'POST') { mayPerson('removePerson'); db.prepare('UPDATE users SET deleted_at = NULL WHERE id = ?').run(t.id); superLog(s, 'restore person', t.name, t.company_id); return sendJson(res, 200, { ok: true }); }
      if (parts[4] === 'reset-password' && m === 'POST') {
        may('resetPassword');
        resettable(t, s);
        if (protectedSuper) fail(403, 'Only the primary super admin can reset another super admin’s password.');
        const r = makeReset(t, s, 'super');
        superLog(s, 'reset password link', `${t.name} (${t.role}) · ${t.email}`, t.company_id);
        return sendJson(res, 200, resetOut(t, r));
      }
      if (parts[4] === 'reset-pin' && m === 'POST') { may('resetPin'); if (t.role !== 'staff') fail(400, 'Only staff have a PIN.'); if (t.password_hash) fail(400, `${t.name.split(' ')[0]} signs in with email now. Use Set Temporary Password instead.`); db.prepare('UPDATE users SET pin_hash = NULL WHERE id = ?').run(t.id); db.prepare('DELETE FROM sessions WHERE user_id = ?').run(t.id); clearPinLimits(t.id); superLog(s, 'reset PIN', t.name, t.company_id); return sendJson(res, 200, { ok: true }); }
      /* Set Temporary Password and Cancel Temporary (Nov 24): the Mise team roles that reset passwords and PINs (Owner,
       * Manager; never Support). Owners and managers follow Reset Password's rules; staff, Reset PIN's. */
      if (parts[4] === 'temporary' && (m === 'POST' || m === 'DELETE')) {
        if (t.role === 'staff') {
          may('resetPin');
          if (t.deleted_at) fail(400, 'Restore this person first.');
          if (t.company_id && !companyRow(t.company_id)) fail(400, 'Restore their company first.');
        } else {
          may('resetPassword');
          resettable(t, s);
          if (protectedSuper) fail(403, 'Only the primary super admin can set another super admin’s password.');
        }
        if (m === 'DELETE') {
          cancelTemp(t, s);
          superLog(s, 'cancel temporary password', `${t.name} (${t.role})`, t.company_id);
          return sendJson(res, 200, { ok: true, name: t.name });
        }
        const r = await setTemp(t, s, await readJson(req));
        superLog(s, 'set temporary password', `${t.name} (${t.role}) · ${r.email} · until ${r.until}`, t.company_id);
        return sendJson(res, 200, r);
      }
      if (parts[4] === 'sign-in-as' && m === 'POST') {
        may('signInAs');
        if (t.role === 'superadmin') fail(400, 'Super admins can’t sign in as each other.');
        if (t.deleted_at) fail(400, 'Restore this person first.');
        superLog(s, 'sign in as', `${t.name} (${t.role})`, t.company_id);
        endSession(db, c.token);
        const token = createSession(db, t.id, { days: 1, impersonator: s.id });
        return sendJson(res, 200, { user: publicUser({ ...t, impersonator_id: s.id }) }, { 'Set-Cookie': sessionCookies(token, { secure: isSecure(req), days: 1 }) });
      }
      if (m === 'DELETE') {
        if (t.id === s.id) fail(400, 'You can’t delete your own account.');
        mayPerson('removePerson');
        if (protectedSuper || (t.role === 'superadmin' && !s.super_primary)) fail(403, 'Only the owner can remove a teammate.');
        db.prepare('UPDATE users SET deleted_at = ? WHERE id = ?').run(now(), t.id);
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(t.id);
        dropTemps(t.id, s.id);
        superLog(s, 'delete person (30 days to restore)', `${t.name} (${t.role})`, t.company_id);
        return sendJson(res, 200, { ok: true });
      }
    }
    /* ---- the Mise team: only the Owner invites, changes roles and removes (Nov 16) ---- */
    if (p === '/api/super/admins/invite' && m === 'POST') {
      may('team', 'Only the owner adds people to the Mise team.');
      const b = await readJson(req);
      const email = String(b.email || '').trim().toLowerCase();
      if (!validEmail(email)) fail(400, 'Enter a valid email address.');
      const role = b.teamRole === undefined ? 'manager' : String(b.teamRole);
      if (!GIVABLE.includes(role)) fail(400, 'Pick Manager or Support.');
      if (db.prepare('SELECT 1 FROM users WHERE email = ? AND deleted_at IS NULL').get(email)) fail(409, 'That email already has an account.');
      const link = makeInvite(s, email, 'superadmin', null, null, { superRole: role });
      const mail = await mailInvite(s, email, link, 'superadmin', null, null, '/api/super/admins/invite');
      superLog(s, 'invite to the Mise team', `${email} · ${TEAM_ROLES[role]}${sentNote(mail)}`);
      return sendJson(res, 200, { link, email, teamRole: role, days: INVITE_DAYS, mail });
    }
    if (parts[2] === 'admins' && parts[3] === 'invites' && parts[4] && m === 'DELETE') {
      may('team', 'Only the owner changes the Mise team.');
      const inv = db.prepare("SELECT email FROM invites WHERE substr(token_hash,1,16) = ? AND role = 'superadmin' AND used_at IS NULL").get(parts[4]);
      if (!inv) fail(404, 'That invite is gone already.');
      db.prepare("DELETE FROM invites WHERE substr(token_hash,1,16) = ? AND role = 'superadmin' AND used_at IS NULL").run(parts[4]);
      superLog(s, 'cancel Mise team invite', inv.email);
      return sendJson(res, 200, { ok: true });
    }
    if (p === '/api/super/log' && m === 'GET') {
      may('log');
      const rows = db.prepare(`SELECT a.id, a.action, a.detail, a.at, a.team_role, u.name, u.role, u.super_role, u.super_primary, c.name company FROM audit a LEFT JOIN users u ON u.id = a.user_id
        LEFT JOIN companies c ON c.id = a.company_id WHERE a.action LIKE 'super:%' ORDER BY a.id DESC LIMIT 300`).all();
      // Who did it and their team role then (rows from before Nov 16: their role now)
      return sendJson(res, 200, { log: rows.map((r) => ({ id: r.id, action: r.action.replace(/^super: /, ''), detail: r.detail, at: r.at, name: r.name, company: r.company,
        teamRole: r.team_role || teamRole(r) })) });
    }
    fail(404, 'Not found.');
  };
}
