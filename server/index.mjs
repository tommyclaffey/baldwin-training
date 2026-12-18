// Mise server (The Baldwin's training app): the built app, the content API, sign-in and uploads. No dependencies.
import { migrateDemo, purgeDemos, cleanOrphans, dropDemo, startDemo, demoBlocks, isDemoCompany, demoKind, DEMOS, demoMediaOf, demoMediaPath, demoMediaAllowed } from './demo.mjs';
import http from 'node:http';
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { openDb, audit, now, MEDIA_DIR } from './db.mjs';
import { sessionUser, SESSION_COOKIE, LoginLimiter, sessionCookie, endSession, clientIp } from './auth.mjs';
import { accountRoutes, bootAccounts, companyOf, canEdit, storeOf } from './accounts.mjs';
import { teamCan, viewOnly, VIEW_ONLY_MESSAGE } from './miseteam.mjs';
import { activeTemp, tempOut } from './temppass.mjs';
import { legalPage } from './legal.mjs';
import { assemble, fullIndex, isCachedIndex, warmContent, ordered, glassTitles, basePage, baseIndex, sidebarCounts, withStore, canOpen } from './content.mjs';
import { archivedList, ARCHIVE_GROUPS } from './archive.mjs';
import { wineTargets, wineVideos, setWineVideo, seedWineVideos } from './wine.mjs';
import { COLLECTIONS, SHARED, LOCAL_KEYS, BASE_COURSES, BASE_SECTIONS, publicSchemas, seed, listEntries, listArchived, getEntry, createEntry, updateEntry, archiveEntry, restoreEntry, moveEntry, libraryList, sharedWith } from './cms.mjs';
import { slugify } from './templates.mjs';
import { startScan, cutScan, lastCut, lastCutPng, warmScanner, warmOnStart, spinFrame, spinFrames, spinPhoto, spinAlign, spinAligned, spinOdd, dropSpinSet, SPIN_PHOTOS, onScannerFallback } from './scanner.mjs';
import { personPath, personSummary, isPathSignoff, validJobs, JOBS, leadCanSign, leadJobsOf } from './paths.mjs';
import { pathCtxFor, teamRows, signoffQueue, quizWeek, newCertificates, lastEdits, bookTiles, reminderText, addNote, pathSteps, personRow, todayIso, addDays } from './team.mjs';
import { lockedTopics, isInviteKey } from './invite.mjs';
import { certificatesFor } from './certs.mjs';
import { passFor } from './quizgen.mjs';
import { score as scoreQuiz, results as quizResults, signable, catalog as quizCatalog, startQuiz, customId, titleFor, reviewQueue, setMark, REVIEW } from './quiz.mjs';
import { topicList, questionPool } from './quizgen.mjs';
import { chapterBySlug, markRead, programText } from './manual.mjs';
import * as chat from './chat.mjs';
import { initOps, encryptedBackup, logError, recentErrors, opsAllowed, clientErrorAllowed, recordOps, seenProblem, safeClientPath } from './ops.mjs';
import { hqHomeRoutes } from './hqhome.mjs';
import { enterStore, isBrgCompany } from './variant.mjs';
import { migrateAcks, ackOf, signAck, ACK_KEY, ACK_LEVEL } from './acks.mjs';
import * as prep from './prep.mjs';
import * as tips from './tips.mjs';
import * as tipYear from './tipyear.mjs'; // Dec 6: Tips → Year
import { initCompanyData, companyDataRoutes, ownedFiles } from './companydata.mjs';
import { writeFilesBackup, bytesOf, roomLeft, fullMessage, storageCapBytes, mediaVisible } from './files.mjs';
import * as captions from './captions.mjs';
import { migrateImports, importRoutes } from './menuimport.mjs';
import { initAccounts, accountIds, publicFile } from './account.mjs';
import { initLawState } from './lawstate.mjs';
import { getReady } from './signup.mjs';
import { zip } from './zip.mjs';
import { migrateBilling, billingFor, startCheckout, portalUrl, verifySignature, applyEvent } from './billing.mjs';
import { APP_URL } from './mail.mjs';
import { ownPage, cleanStory, saveStory, cleanFloor, saveOwn, hasFloor, floorSectionNames } from './ownpages.mjs';
import { accountByLink, accountHtml, miseHtml, linkOf, isReserved, fixAccountSlugs, DEMO_LINKS, SLUG, setDataShare } from './links.mjs';
import { migrateLooks, yourLookRoutes, lookFileFor, dataShareFor, lookPayload } from './yourlook.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DIST = path.join(ROOT, 'dist');
const PORT = process.env.PORT === undefined || process.env.PORT === '' ? 8080 : Number(process.env.PORT); // 0 = any free port (the tests use it)
const MAX_UPLOAD = 600 * 1024 * 1024;
const db = openDb();
initAccounts(db); // Nov 16: account content on the volume (server/account.mjs), read before the seeds
{ const ids = accountIds(); console.log(ids.length ? `Account content: ${ids.map((id) => `company ${id}`).join(', ')}` : 'Account content: none on this volume (every company reads the shared templates)'); }
initOps(db);
initCompanyData(db); // Nov 14: data export and delete (company_deletions)
migrateBilling(db); // Dec 18: companies' Stripe columns (server/billing.mjs; off until the Stripe variables are set)
initLawState(db); // Nov 21: companies.state, for the Michigan-law note on law lessons (server/lawstate.mjs)
LoginLimiter.useDb(db); // Nov 10: lockouts survive a redeploy
captions.migrateCaptions(db); // Nov 14: media.captions (server/captions.mjs)
seed(db);
seedWineVideos(db);
bootAccounts(db);
migrateLooks(db); // Nov 22: Your Look (looks, look_reads, look_changes) before the demo sweep, which wipes demos' looks
setDataShare((co) => dataShareFor(db, co), (id) => lookPayload(db, id)?.spec || null);
migrateAcks(db); migrateImports(db); migrateDemo(db); purgeDemos(db); // acks and imports first: demo copies seed and drop them
fixAccountSlugs(db); // Nov 19: an account's link can never be an app address (after migrateDemo: it reads companies.demo; server/links.mjs)
try { const n = cleanOrphans(db); if (n) console.log(`Removed ${n} quiz history rows of people who no longer exist`); } catch (e) { console.error('orphan cleanup', e); }
// Nov 14: last week's prep summary posts to each store's #Bar on Monday mornings (server/prep.mjs, postWeekly)
prep.startWeekly(db, (e) => logError(db, 'server', 'weekly prep post', e));
// Nov 30: a bottle cut that couldn't use BiRefNet on fal (and used IS-Net here) shows in the Error Log and the nightly email.
onScannerFallback((msg) => logError(db, 'server', 'bottle scanner · BiRefNet (fal) → IS-Net', new Error(msg)));
setInterval(() => { try { purgeDemos(db); } catch { /* next hour */ } }, 3600e3).unref();
try { warmContent(db); } catch (e) { console.error('warm-up', e); } // before listening: the first visitor doesn't wait for it
// Nov 15 (audit 19): fresh demo starts are limited per address; switching employee ↔ manager inside a demo isn't a new
// start (it swaps the copy), so it has its own, much higher cap. A demo on shared event or office Wi-Fi used to lock
// everyone out after 30 switches.
const demoLimiter = new LoginLimiter(60, 60 * 60_000, 'demo-start'); // 60 fresh demo starts an hour per address
const demoSwitchLimiter = new LoginLimiter(300, 60 * 60_000, 'demo-switch'); // role switches an hour per address
const quizLimiter = new LoginLimiter(60, 60 * 60_000); // 60 quiz saves an hour per address
// Bottle scanner in the demo (Nov 12, Tommy: "scanner sounds good"): the same scanner, with limits. Real companies have none.
//   per demo copy: 10 photos read, 60 cuts, 5 saved photos (a spin counts as one) · per address: 30 photos and 150 cuts an hour
//   photos up to 8 MB and 40 megapixels · saved files go to media/demo/<demo>/ and are deleted with the demo
const DEMO_SCAN = { scans: 10, cuts: 60, saves: 5, bytes: 8e6, pixels: 40e6 };
const demoScanIp = new LoginLimiter(30, 60 * 60_000, 'demo-scan-ip');
const demoCutIp = new LoginLimiter(150, 60 * 60_000, 'demo-cut-ip');
const demoScans = new LoginLimiter(DEMO_SCAN.scans, 48 * 3600e3, 'demo-scan'); // keyed by the demo's random slug
const demoCuts = new LoginLimiter(DEMO_SCAN.cuts, 48 * 3600e3, 'demo-cut');
// Photo by Photo (Nov 18): 12 photos, each cut out on its own. Each photo counts as one cut (not a photo read), so a demo's
// 60 cuts cover a full spin with retakes; a demo copy also stops at 36 spin photos (three spins' worth). Everyone, demo or
// not, is held to 240 spin photos an hour per person: about 20 spins, far more than a manager walking the back bar needs.
const demoSpinPhotos = new LoginLimiter(36, 48 * 3600e3, 'demo-spin-photo');
const spinPhotoUser = new LoginLimiter(240, 60 * 60_000, 'spin-photo-user');

// Nov 10 (audit): a Content-Security-Policy, so an injected script can't run or send data anywhere. Only our own scripts;
// styles inline (the design's layout is drawn with style attributes) plus Google Fonts; images from us, YouTube thumbnails,
// data: and blob: (the bottle scanner); video embeds from YouTube only. HSTS: .app is HTTPS-only in browsers already.
const CSP = ["default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https://i.ytimg.com https://img.youtube.com", "media-src 'self' blob:", "frame-src 'self' https://www.youtube-nocookie.com https://www.youtube.com",
  "connect-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'",
  // Nov 12, Tommy: the live demo opens in his portfolio's link viewer (an iframe on tommyclaffey.com), like Growth and
  // Queue. Only that site may frame the app; X-Frame-Options went, because SAMEORIGIN would still refuse it.
  "frame-ancestors 'self' https://tommyclaffey.com https://www.tommyclaffey.com"].join('; ');
const SECURITY = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy': CSP, 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains', 'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()' };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.m4v': 'video/mp4', '.vtt': 'text/vtt; charset=utf-8' };

class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const fail = (status, message) => { throw new HttpError(status, message); };

function cookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
const isSecure = (req) => req.headers['x-forwarded-proto'] === 'https';

const RETURN_COOKIE = 'bt_return';
/** Your own sign-in, kept aside while you look at the demo (a day at most). */
function returnCookie(token, { secure = false, clear = false } = {}) {
  const parts = [`${RETURN_COOKIE}=${clear ? '' : encodeURIComponent(token)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', clear ? 'Max-Age=0' : 'Max-Age=86400'];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}
/* Nov 11 (speed): JSON goes compressed when the browser takes it (brotli, else gzip). Railway's edge only compresses the
 * app's own files, so the 1 MB search index was going out raw on every sign-in. Small answers (under 1 KB) go as they are. */
const MIN_PACK = 1024;
/** brotli or gzip, whichever the request accepts (brotli first), or null. */
function encodingFor(res) {
  const ok = new Map();
  for (const part of String(res.acceptEncoding || '').toLowerCase().split(',')) {
    const [name, ...params] = part.trim().split(';');
    const q = params.map((x) => /^\s*q=([\d.]+)/.exec(x)).find(Boolean);
    if (name) ok.set(name.trim(), q ? Number(q[1]) : 1);
  }
  return ok.get('br') > 0 ? 'br' : ok.get('gzip') > 0 ? 'gzip' : null;
}
const pack = (raw, enc, quality = 6) => (enc === 'br'
  ? zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: quality, [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_TEXT, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length } })
  : zlib.gzipSync(raw, { level: 6 }));
/** `packed` (optional): { br, gzip, quality } kept by the caller, so an answer that doesn't change is compressed once. */
function sendJson(res, status, body, headers = {}, packed = null) {
  let enc = encodingFor(res), out = enc && packed?.[enc];
  if (!out) {
    const raw = Buffer.from(JSON.stringify(body));
    if (raw.length < MIN_PACK) enc = null;
    out = enc ? pack(raw, enc, packed?.quality) : raw;
    if (enc && packed) packed[enc] = out;
  }
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Accept-Encoding', ...SECURITY, ...headers,
    ...(enc ? { 'Content-Encoding': enc } : {}), 'Content-Length': out.length });
  res.end(out);
}
/** The search index as sent: kept with the cached index it came from (server/content.mjs), so it's written and compressed
 *  once per change to the book, not per sign-in. The Mise demo's index is read per person, so it's packed per request. */
const packedIndex = new WeakMap();
const indexBytes = (list) => { let p = packedIndex.get(list); if (!p) packedIndex.set(list, (p = { quality: 9 })); return p; };

function readJson(req, limit = 2_000_000) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new HttpError(413, 'That’s too much text to save at once.')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(new HttpError(400, 'The request was not valid JSON.')); } });
    req.on('error', reject);
  });
}

const ctx = (req) => {
  const token = cookies(req)[SESSION_COOKIE];
  const user = sessionUser(db, token);
  if (user) db.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').run(now(), user.id);
  const store = user ? storeOf(db, user) : null;
  return { token, user, company: companyOf(user), store: store?.id ?? null, storeRow: store };
};
/** Is the company this request works in outside Baldwin Restaurant Group (Nov 11: the Mise demo; Nov 16: any company that
 *  isn't BRG's, whatever its look)? BRG's own menu sections and notes are its account's, not part of a look. */
const notBrg = (c) => !!c.company && !isBrgCompany(db, c.company);
/** The Baldwin group's own house-cocktail menu sections (the BRG Staples list, Testa Barra's cart). */
const BALDWIN_SECTIONS = new Set(['BRG Staples', 'Barra Cart']);
/** Tonight, in the restaurant's time zone (Metro Detroit). */
/** Nov 25 · Add a Bottle: Scan on My Phone handoffs (token → the desktop's request and the phone's photo), in memory. */
const handoffs = new Map();
const HANDOFF_MS = 20 * 60e3;
const restaurantDay = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Detroit' });

/** Anyone signed in (staff included): reading the book, taking quizzes. */
function needReader(c, req) {
  if (!c.user) fail(401, 'Sign in to read the book.');
  if (req.method !== 'GET' && req.headers['x-bt'] !== '1') fail(403, 'Request blocked.');
  return c.user;
}
/** Owners, managers and super admins: editing, sign-offs, uploads. */
function needUser(c, req) {
  if (!c.user) fail(401, 'Sign in to make changes.');
  if (req.method !== 'GET' && req.headers['x-bt'] !== '1') fail(403, 'Request blocked.');
  if (!canEdit(c.user)) fail(403, 'Only managers can do that.');
  return c.user;
}
const needOwner = (c, req) => { const u = needUser(c, req); if (u.role !== 'owner' && u.role !== 'superadmin') fail(403, 'Only an owner can do that.'); return u; };
/** Every store reads a book: The Baldwin's designed one, or the shared library plus the store's own content. */
const needBook = needReader;
/** Editing a store's own content: a manager of that store. */
const needEditor = needUser;
/** The shared library (classics, wine videos) is every company's, so only a super admin changes it. */
const needLibrary = (c, req) => { const u = needUser(c, req); if (!teamCan(u, 'library')) fail(403, 'The shared library is kept by the app’s team. Ask us if something needs changing.'); return u; };
const inStore = (c, fn) => withStore(c.storeRow, fn, c.user);

const clean = (s, max = 4000) => String(s ?? '').slice(0, max);
const validEmail = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(e || ''));
const validPassword = (p) => String(p || '').length >= 10;

function youtubeId(url) {
  const s = String(url || '').trim();
  const m = s.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/) || s.match(/^([A-Za-z0-9_-]{11})$/);
  return m ? m[1] : null;
}
/** Storage cap (Nov 16, server/files.mjs): refuse a write that would take the company past its cap or the volume too low. */
const usedBy = (company) => bytesOf(ownedFiles(db, company));
function needRoom(company, adding) {
  const used = usedBy(company);
  if (adding > roomLeft(used)) fail(413, fullMessage(used));
  return used;
}
/** A demo's saved scans so far (archived ones count: the file is still there). */
const demoSaves = (companyId) => db.prepare("SELECT COUNT(*) n FROM media WHERE company_id = ? AND file LIKE 'demo/%'").get(companyId).n;
const demoFull = `This demo has saved its ${DEMO_SCAN.saves} photos. Refresh the page for a fresh demo.`;
/** Write a scanned photo (already re-encoded by the scanner, no metadata). A demo's go in its own folder. Returns the
 *  path under media/. A random part keeps a demo's file names unguessable. */
function saveScan(demoDir, name, jpg) {
  const rel = demoDir ? `${demoDir}/${crypto.randomBytes(6).toString('hex')}-${name}` : name;
  if (demoDir) fs.mkdirSync(demoMediaPath(demoDir), { recursive: true });
  fs.writeFileSync(path.join(MEDIA_DIR, rel), jpg);
  return rel;
}
const mediaOut = (m) => ({ id: m.id, kind: m.kind, title: m.title, url: m.file ? '/media/' + m.file : null, mime: m.mime, size: m.size, youtubeId: m.youtube_id, createdAt: m.created_at,
  captions: m.captions ? '/media/' + m.captions : null });

/* ------------------------------ item data ------------------------------ */
const str = (v, max = 600) => clean(v, max).trim();
const strList = (v, max = 40) => (Array.isArray(v) ? v : []).map((x) => str(x, 400)).filter(Boolean).slice(0, max);
const link = (v) => { const s = str(v, 200); return s.startsWith('/') ? s : ''; };
const media = (v) => {
  if (!v || typeof v !== 'object') return null;
  if (v.kind === 'youtube' && youtubeId(v.youtubeId || v.url)) return { kind: 'youtube', youtubeId: youtubeId(v.youtubeId || v.url), title: str(v.title, 200) };
  if (v.kind === 'file' && typeof v.url === 'string' && v.url.startsWith('/media/')) return { kind: 'file', url: v.url, mime: str(v.mime, 80), title: str(v.title, 200) };
  return null;
};
const imageUrl = (v) => { const s = str(v, 300); return s.startsWith('/media/') || s.startsWith('/img/') ? s : ''; };

/** What a super admin without two-step sign-in can still reach: their account, to turn it on. */
const SUPER_BEFORE_TWO_STEP = new Set(['/api/me', '/api/2fa/start', '/api/2fa/enable', '/api/password', '/api/logout', '/api/chat/unread', '/api/super/overview']);
/** What a Support teammate can still send while they look around (Nov 16, server/miseteam.mjs): their own account, picking
 *  a company or store to look at, the way back from Sign In As, and the app's own error reports. */
const VIEW_ONLY_WRITES = new Set(['/api/logout', '/api/password', '/api/2fa/start', '/api/2fa/enable', '/api/store',
  '/api/demo/exit', '/api/client-error', '/api/scan/ready']);

/* ------------------------------ routes ------------------------------ */
const accounts = accountRoutes({ db, fail, sendJson, readJson, str, isSecure });
// AI menu import (Nov 14, server/menuimport.mjs): owners and managers. Reads per store a day (each read is one Claude API call);
// a demo copy reads its sample menu (no API call) up to 20 times.
const imports = importRoutes({ db, fail, sendJson, readJson, needEditor: (c, req) => needEditor(c, req),
  isDemo: (co) => isDemoCompany(db, co), brandOf: (co) => (isBrgCompany(db, co) ? 'baldwin' : 'mise'), // BRG's sections, or not (not the look)
  limiter: new LoginLimiter(12, 24 * 3600e3, 'menu-read'), demoLimiter: new LoginLimiter(20, 24 * 3600e3, 'menu-read-demo') });
const companyData = companyDataRoutes({ db, fail, sendJson, readJson, isDemoCompany });
// Your Look from your website (Nov 22, server/yourlook.mjs): 10 website reads a day per company; a demo copy 5; 20 an hour
// per address (a demo visitor can start many demos).
const yourLook = yourLookRoutes({ db, fail, sendJson, readJson, isDemo: (co) => isDemoCompany(db, co), clientIp,
  limiter: new LoginLimiter(10, 24 * 3600e3, 'look-read'), demoLimiter: new LoginLimiter(5, 48 * 3600e3, 'look-read-demo'), ipLimiter: new LoginLimiter(20, 60 * 60_000, 'look-read-ip') });
const hqHome = hqHomeRoutes({ db, fail, sendJson });
async function api(req, res, url) {
  const c = ctx(req);
  enterStore(db, c.storeRow); // Nov 11: BRG's companies read BRG's Hospitality Program, everyone else the generic one
  const m = req.method;
  const p = url.pathname;
  const parts = p.split('/').filter(Boolean); // ['api', ...]

  // Behind the scenes (Nov 10, server/ops.mjs): health, the nightly encrypted backup and the error report (OPS_TOKEN),
  // and browser errors from the app.
  if (p === '/api/health' && m === 'GET') {
    db.prepare('SELECT 1').get();
    // Nov 16 (HQ home → Health): the hourly Ops check sends OPS_TOKEN, so its visits are counted; anyone else's aren't.
    if (req.headers.authorization && opsAllowed(req)) recordOps(db, 'health');
    return sendJson(res, 200, { ok: true, at: new Date().toISOString() });
  }
  if (p === '/api/ops/backup' && m === 'GET') {
    if (!opsAllowed(req)) fail(404, 'Not found.');
    if (!process.env.BACKUP_KEY || process.env.BACKUP_KEY.length < 24) fail(503, 'BACKUP_KEY isn’t set.');
    let buf;
    try { buf = encryptedBackup(db); } catch (e) { recordOps(db, 'backup', { ok: false, detail: String(e.message || e).slice(0, 200) }); throw e; }
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': buf.length, 'Cache-Control': 'no-store', 'Content-Disposition': `attachment; filename="mise-${new Date().toISOString().slice(0, 10)}.bk"` });
    // Nov 16 (HQ home → Health): the nightly off-site pull leaves a row once it's sent; a cut-off download is marked failed
    let sent = false;
    res.on('close', () => recordOps(db, 'backup', { ok: sent, bytes: buf.length, detail: sent ? null : 'cut off before the end' }));
    return res.end(buf, () => { sent = true; });
  }
  // Nov 14 (security review): which address the rate limits see, to check the proxy's headers after a deploy
  // (curl -H "Authorization: Bearer $OPS_TOKEN" -H "X-Forwarded-For: 192.0.2.1" …/api/ops/ip: "used" should be your own address).
  if (p === '/api/ops/ip' && m === 'GET') {
    if (!opsAllowed(req)) fail(404, 'Not found.');
    return sendJson(res, 200, { used: clientIp(req), xRealIp: req.headers['x-real-ip'] || null, xForwardedFor: req.headers['x-forwarded-for'] || null });
  }
  // Nov 16 (audit 30, server/files.mjs): uploads and account folders, encrypted. ?since=<ISO> = only what changed.
  if (p === '/api/ops/files' && m === 'GET') {
    if (!opsAllowed(req)) fail(404, 'Not found.');
    if (!process.env.BACKUP_KEY || process.env.BACKUP_KEY.length < 24) fail(503, 'BACKUP_KEY isn’t set.');
    const sinceRaw = url.searchParams.get('since');
    const since = sinceRaw ? Date.parse(sinceRaw) : null;
    if (sinceRaw && !Number.isFinite(since)) fail(400, 'since must be a date.');
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store', 'Content-Disposition': `attachment; filename="mise-files-${new Date().toISOString().slice(0, 10)}.bk"` });
    const kind = since == null ? 'full' : 'changes';
    let out;
    try { out = await writeFilesBackup(res, { since }); } catch (e) { logError(db, 'server', '/api/ops/files', e); recordOps(db, 'files', { ok: false, detail: `${kind} · ${String(e.message || e).slice(0, 160)}` }); res.destroy(); return; }
    // Nov 16 (HQ home → Health): the nightly pull of uploads and account folders leaves a row
    return res.end(() => recordOps(db, 'files', { bytes: out.bytes, detail: `${kind} · ${out.files} of ${out.of} files` }));
  }
  if (p === '/api/ops/errors' && m === 'GET') {
    if (!opsAllowed(req)) fail(404, 'Not found.');
    return sendJson(res, 200, { errors: recentErrors(db, Math.min(168, Number(url.searchParams.get('hours')) || 24)) });
  }
  if (p === '/api/client-error' && m === 'POST') {
    const ip = clientIp(req);
    if (req.headers['x-bt'] !== '1' || !clientErrorAllowed(ip)) { res.writeHead(204); return res.end(); }
    const b = await readJson(req, 20_000).catch(() => ({}));
    // Nov 25: a problem someone saw (page list, a page, sign-in) gets its own kind and plain words (server/ops.mjs)
    const seen = b && typeof b.event === 'string' ? seenProblem(b) : null;
    if (seen) logError(db, 'seen', seen.path, { message: seen.message, stack: seen.detail }, c.user?.id ?? null);
    else if (!b?.event) logError(db, 'client', safeClientPath(b.path), { message: String(b.message || 'Browser error'), stack: String(b.stack || '') }, c.user?.id ?? null);
    res.writeHead(204); return res.end();
  }

  // Nov 14 (security review): every write carries X-BT, sign-in and sign-out included. A plain form on another site can't
  // set the header, so it can't sign someone in to an account it chose, or out of theirs. (The app's own calls all send it.)
  // Dec 18: Stripe's webhook is the one exception: Stripe can't send the header, and the route checks Stripe's signature instead.
  if (m !== 'GET' && m !== 'HEAD' && req.headers['x-bt'] !== '1' && p !== '/api/stripe/webhook') fail(403, 'Request blocked.');

  // The public demo (Nov 2): /demo starts a private copy; a demo visitor can't change accounts or upload.
  // Nov 4, Tommy: "I need the demo account to be a completely separate account, not changing the Baldwin account."
  // Opening the demo used to replace your own sign-in in that browser. Now your session is kept aside (bt_return) and
  // "Exit Demo" puts it back.
  if (p === '/api/demo/start' && m === 'POST') {
    if (req.headers['x-bt'] !== '1') fail(403, 'Request blocked.');
    const ip = clientIp(req);
    // Already in a demo: this is a switch (employee ↔ manager), not a new visitor.
    const switching = !!(c.user && isDemoCompany(db, c.user.company_id));
    const limiter = switching ? demoSwitchLimiter : demoLimiter;
    if (!limiter.check(ip)) fail(429, switching ? 'That’s a lot of switching from here. Try again in a few minutes.' : 'Too many demos from here. Try again in an hour.');
    const b = await readJson(req, 2000);
    // Nov 11: two demos. `demo: 'mise'` is Fig & Fire in the Mise look (/demo/mise); anything else is The Baldwin's (/demo).
    const which = Object.hasOwn(DEMOS, String(b.demo)) ? String(b.demo) : 'baldwin';
    const r = startDemo(db, String(b.role || ''), which);
    if (!r) fail(400, 'Pick a role to start.');
    limiter.record(ip);
    const secure = isSecure(req);
    const set = [sessionCookie(r.token, { secure, days: 1, embeddable: true })];
    if (c.user && !isDemoCompany(db, c.user.company_id)) set.push(returnCookie(c.token, { secure }));
    // switching demo roles: the old copy goes with its session (like a refresh), so switches never pile up copies
    else if (switching) dropDemo(db, c.user.company_id);
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': set });
  }
  // Nov 7, Tommy: "have all my demo restart after a refresh". A refresh swaps this visitor's copy for a new one, same role.
  // Not counted against the start limit: it replaces a copy, so nothing piles up.
  if (p === '/api/demo/restart' && m === 'POST') {
    if (req.headers['x-bt'] !== '1') fail(403, 'Request blocked.');
    if (!c.user || !isDemoCompany(db, c.user.company_id)) return sendJson(res, 200, { restarted: false });
    const r = startDemo(db, c.user.role === 'staff' ? 'employee' : 'manager', demoKind(db, c.user.company_id)); // same demo, same role
    dropDemo(db, c.user.company_id);
    return sendJson(res, 200, { restarted: true }, { 'Set-Cookie': [sessionCookie(r.token, { secure: isSecure(req), days: 1, embeddable: true })] });
  }
  // Is there a real account to go back to? Only true inside a demo opened from one.
  if (p === '/api/demo/return' && m === 'GET') {
    const back = cookies(req)[RETURN_COOKIE];
    const kept = back ? sessionUser(db, back) : null;
    return sendJson(res, 200, { own: !!(c.user && isDemoCompany(db, c.user.company_id) && kept && !isDemoCompany(db, kept.company_id)) });
  }
  if (p === '/api/demo/exit' && m === 'POST') {
    if (req.headers['x-bt'] !== '1') fail(403, 'Request blocked.');
    const secure = isSecure(req);
    // Nov 17 (Tommy: "we have so many duplicate companies"): leaving takes the visitor's copy with it, so a finished demo
    // (and every nightly smoke run, scripts/smoke.mjs) leaves nothing behind. dropDemo only ever removes a demo copy.
    if (c.user && isDemoCompany(db, c.user.company_id)) { endSession(db, c.token); dropDemo(db, c.user.company_id); }
    const back = cookies(req)[RETURN_COOKIE];
    const ok = back && sessionUser(db, back) && !isDemoCompany(db, sessionUser(db, back).company_id);
    return sendJson(res, 200, { ok: true, restored: !!ok }, { 'Set-Cookie': [
      ok ? sessionCookie(back, { secure }) : sessionCookie('', { clear: true, secure }), returnCookie('', { secure, clear: true }),
      ...(secure ? [sessionCookie('', { clear: true, secure, embeddable: true })] : [])] });
  }
  if (c.user && isDemoCompany(db, c.user.company_id) && demoBlocks(p, m)) fail(403, 'That’s switched off in the demo.');
  // Nov 14 (security review): super admins need two-step sign-in before the super admin area opens, but without it they
  // could still work in The Baldwin (every super admin's default company) and switch to any store. Until it's on, only
  // their own account answers.
  if (c.user?.role === 'superadmin' && !c.user.totp_on && !c.user.impersonator_id && !SUPER_BEFORE_TWO_STEP.has(p)) {
    fail(403, 'Turn on two-step sign-in on Your Account first. Super admins need it before they can open any company.');
  }
  // Nov 16: Mise's Support teammates look and change nothing, in a company or signed in as someone (server/miseteam.mjs).
  // (Super Admin's own routes check each role themselves, in server/accounts.mjs)
  if (m !== 'GET' && m !== 'HEAD' && viewOnly(c.user) && !VIEW_ONLY_WRITES.has(p) && !p.startsWith('/api/super/')) fail(403, VIEW_ONLY_MESSAGE);
  // Company data (Nov 14, server/companydata.mjs): an owner's export and deletion request; the super admin's confirm.
  if ((p.startsWith('/api/company/') || p.startsWith('/api/super/deletions')) && (await companyData(req, res, url, c)) !== false) return;
  // The Mise HQ home (Nov 16, server/hqhome.mjs): the home, the Sign In As picker's people, the error log, the sidebar's counts.
  if (p.startsWith('/api/super/') && (await hqHome(req, res, url, c)) !== false) return;
  // Privacy, Terms and Help (Nov 16, server/legal.mjs): public once content/legal.md's four blanks are filled. Until then
  // they're "not found" for everyone but a super admin (signed in as themselves, two-step on), who gets the draft preview.
  const lm = /^\/api\/legal\/([a-z]+)$/.exec(p);
  if (lm && m === 'GET') {
    const page = legalPage(lm[1]);
    const previewer = c.user?.role === 'superadmin' && !c.user.impersonator_id && !!c.user.totp_on;
    if (!page || (page.draft && !previewer)) fail(404, 'Not found.');
    return sendJson(res, 200, page);
  }
  if ((await accounts(req, res, url, c)) !== false) return;
  if ((await imports(req, res, url, c)) !== false) return;
  if ((p.startsWith('/api/your-look') || p.startsWith('/api/looks/')) && (await yourLook(req, res, url, c)) !== false) return;

  /* quizzes: everyone signed in. A person's records are keyed 'u<id>' (older phone-only records keep their device id). */
  if (p === '/api/quiz/attempt' && m === 'POST') {
    const u = needReader(c, req);
    if (!quizLimiter.check('u' + u.id)) fail(429, 'Too many saves. Try again in an hour.');
    const b = await readJson(req, 150_000); // a Full Quiz can be hundreds of questions (Nov 6: 50, 100 and Full didn't save)
    if (/^t:/.test(String(b.quiz || '')) && lockedTopics(db, u, c.store).has(String(b.quiz).slice(2))) fail(403, 'That level is by invitation. Ask your manager.');
    const r = scoreQuiz(db, c.store, String(b.quiz || ''), b.items, b.answers);
    if (!r) fail(400, 'That quiz didn’t match. Reload and try again.');
    quizLimiter.record('u' + u.id);
    db.prepare('INSERT INTO quiz_attempts(device,name,quiz,score,total,answers,at,company_id,user_id,store_id) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run('u' + u.id, u.name, b.quiz, r.score, r.total, JSON.stringify({ items: b.items, answers: b.answers.map(Number) }), now(), c.company, u.id, c.store);
    return sendJson(res, 200, r);
  }
  // The quizzes for this store: topics to pick from, built-in and team quizzes.
  if (p === '/api/quiz/catalog' && m === 'GET') {
    const u = needReader(c, req); const cat = quizCatalog(db, c.store);
    // Nov 12: a level by invitation (Master of the Bar) stays out of the list until this person is invited
    const locked = lockedTopics(db, u, c.store);
    if (!locked.size) return sendJson(res, 200, cat);
    return sendJson(res, 200, { ...cat, topics: cat.topics.filter((t) => !locked.has(t.key)), quizzes: cat.quizzes.filter((q) => !(q.topics || []).some((t) => locked.has(t))) });
  }
  // A fresh attempt: a built-in, team or pre-shift quiz by id, or a custom mix of topics.
  if (p === '/api/quiz/start' && m === 'POST') {
    const reader = needReader(c, req);
    const b = await readJson(req);
    let id = String(b.quiz || '');
    const locked = lockedTopics(db, reader, c.store);
    if (/^t:/.test(id) && locked.has(id.slice(2))) fail(403, 'That level is by invitation. Ask your manager.');
    if (!id && Array.isArray(b.topics)) {
      const known = new Set(topicList(questionPool(db, c.store)).map((t) => t.key));
      const topics = b.topics.map(String).filter((t) => known.has(t) && !locked.has(t));
      if (!topics.length) fail(400, 'Pick at least one topic.');
      id = customId(topics, [0, 5, 10, 20, 50, 100].includes(Number(b.count)) ? Number(b.count) : 10);
    }
    const q = startQuiz(db, c.store, id, reader.id, { fresh: b.fresh === true });
    if (!q && id === REVIEW) fail(404, 'Your review queue is empty.');
    if (!q) fail(404, 'We couldn’t find that quiz.');
    return sendJson(res, 200, q);
  }
  // The review queue: what this person marked red or yellow, and saving a mark after each answer.
  if (p === '/api/quiz/review' && m === 'GET') { const u = needReader(c, req); return sendJson(res, 200, reviewQueue(db, c.store, u.id)); }
  // A Study Guide lesson is done when its 3 quick-check cards are answered right (Nov 1).
  if (p === '/api/study/done' && m === 'POST') {
    const u = needReader(c, req);
    const b = await readJson(req);
    const key = String(b.key || '');
    const mm = /^([a-z0-9-]+)#(\d+)$/.exec(key);
    const ch = mm && chapterBySlug(mm[1]);
    if (!ch || !ch.sections[Number(mm[2])]) fail(400, 'That lesson wasn’t found. Reload and try again.');
    // Nov 2: the Mark Complete box can be unticked too.
    if (b.done === false) db.prepare('DELETE FROM manual_reads WHERE user_id = ? AND slug = ?').run(u.id, key);
    else markRead(db, u.id, key);
    return sendJson(res, 200, { ok: true });
  }
  // The Training Acknowledgment (Nov 11; a Day 1 path step since Nov 12, server/acks.mjs): the words in this company's
  // version, whether this person has signed it, and their trainer's sign-off.
  if (p === '/api/path/ack' && m === 'GET') {
    const u = needReader(c, req);
    const text = programText('hosp').ack || {};
    const so = db.prepare('SELECT s.at, u.name by_name FROM signoffs s LEFT JOIN users u ON u.id = s.by_user WHERE s.device = ? AND s.quiz = ? AND s.store_id = ?').get('u' + u.id, ACK_KEY, c.store);
    return sendJson(res, 200, { level: ACK_LEVEL, script: text.script || null, title: text.title || 'Training Acknowledgment', statement: text.statement || '',
      signed: ackOf(db, u.id, c.store), canSign: true, trainer: so ? { at: so.at, by: so.by_name || null } : null });
  }
  // The person signs it themselves (typed name + "I agree").
  if ((p === '/api/path/ack' || p === '/api/program/ack') && m === 'POST') {
    const u = needReader(c, req);
    const b = await readJson(req);
    // 'hosp-1' is what a page loaded before Nov 12 sends: it's the same acknowledgment
    if (b.level !== undefined && ![ACK_LEVEL, 'hosp-1'].includes(String(b.level))) fail(400, 'That acknowledgment wasn’t found. Reload and try again.');
    const name = str(b.name, 80).replace(/\s+/g, ' ').trim();
    if (name.length < 2) fail(400, 'Type your full name to sign.');
    if (b.agree !== true) fail(400, 'Tick the box to say you’ve read it and agree.');
    const ack = signAck(db, { userId: u.id, storeId: c.store, companyId: c.company, name });
    // Signing asks the trainer for the sign-off: it shows in the manager's Sign-offs waiting (staff only, once, not if signed off)
    const me = db.prepare('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL').get(u.id);
    if (me?.role === 'staff' && me.store_id === c.store && !db.prepare('SELECT 1 FROM signoffs WHERE device = ? AND quiz = ? AND store_id = ?').get('u' + u.id, ACK_KEY, c.store))
      db.prepare('INSERT OR IGNORE INTO signoff_requests(user_id, store_id, company_id, key, at) VALUES (?,?,?,?,?)').run(u.id, c.store, c.company, ACK_KEY, now());
    audit(db, u.id, 'sign acknowledgment', `Training Acknowledgment · ${name}`, c.company);
    return sendJson(res, 200, { ok: true, ack });
  }
  if (p === '/api/quiz/mark' && m === 'POST') {
    const u = needReader(c, req);
    const b = await readJson(req);
    if (!setMark(db, c.store, u.id, String(b.ref || ''), String(b.mark || ''))) fail(400, 'That mark didn’t save. Reload and try again.');
    return sendJson(res, 200, reviewQueue(db, c.store, u.id));
  }
  // Managers save a mix as a quiz for the whole team (it gets sign-offs like the built-in ones).
  if (p === '/api/quiz/sets' && m === 'POST') {
    const u = needUser(c, req);
    const b = await readJson(req);
    const name = str(b.name, 60).trim();
    const known = new Set(topicList(questionPool(db, c.store)).map((t) => t.key));
    const topics = (Array.isArray(b.topics) ? b.topics : []).map(String).filter((t) => known.has(t));
    if (!name) fail(400, 'Give the quiz a name.');
    if (!topics.length) fail(400, 'Pick at least one topic.');
    const count = [0, 5, 10, 20, 50, 100].includes(Number(b.count)) ? Number(b.count) : 10;
    const r = db.prepare('INSERT INTO quiz_sets(company_id,store_id,name,topics,count,created_by,created_at) VALUES (?,?,?,?,?,?,?)').run(c.company, c.store, name, JSON.stringify(topics), count, u.id, now());
    audit(db, u.id, 'add quiz', name, c.company);
    return sendJson(res, 200, { id: 's:' + r.lastInsertRowid });
  }
  if (parts[1] === 'quiz' && parts[2] === 'sets' && parts[3] && m === 'DELETE') {
    const u = needUser(c, req);
    const r = db.prepare('UPDATE quiz_sets SET archived_at = ? WHERE id = ? AND store_id = ? AND archived_at IS NULL').run(now(), Number(parts[3]), c.store);
    if (!r.changes) fail(404, 'We couldn’t find that quiz.');
    audit(db, u.id, 'archive quiz', parts[3], c.company);
    return sendJson(res, 200, { ok: true, archived: true });
  }
  if (p === '/api/quiz/mine' && m === 'GET') {
    const u = needReader(c, req);
    const best = db.prepare('SELECT quiz, MAX(score * 1.0 / total) ratio, MAX(score) best, total, MAX(at) at FROM quiz_attempts WHERE device = ? GROUP BY quiz').all('u' + u.id);
    const signoffs = db.prepare('SELECT quiz, at FROM signoffs WHERE device = ?').all('u' + u.id);
    return sendJson(res, 200, { best: best.map((r) => ({ quiz: r.quiz, best: r.best, total: r.total, at: r.at })), signoffs });
  }
  if (p === '/api/quiz/results' && m === 'GET') {
    needUser(c, req);
    return sendJson(res, 200, { people: quizResults(db, c.store), store: c.storeRow?.name || null });
  }
  /* ---- Certificates (Nov 8): server/certs.mjs. Your own, or (managers) one of your store's staff with ?user= ---- */
  if (p === '/api/certificates' && m === 'GET') {
    const u = needReader(c, req);
    const who = url.searchParams.get('user');
    let row = db.prepare('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL').get(u.id) || u;
    if (who && Number(who) !== u.id) {
      if (!canEdit(u)) fail(403, 'You can only see your own certificates.');
      const x = db.prepare('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL').get(Number(who));
      if (!x || x.company_id !== c.company || x.store_id !== c.store) fail(404, 'We couldn’t find that person.');
      row = x;
    }
    return sendJson(res, 200, { certificates: certificatesFor(db, row, c.store, c.storeRow) });
  }
  /* ---- Job paths (Nov 8): server/paths.mjs ---- */
  if (p.startsWith('/api/path')) {
    const pathCtx = () => pathCtxFor(db, c.storeRow, c.user);
    const userRow = (id) => db.prepare('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL').get(id);
    // A manager's people: staff of the store they're working in, in their company.
    const staffOf = () => db.prepare("SELECT * FROM users WHERE company_id = ? AND store_id = ? AND role = 'staff' AND deleted_at IS NULL ORDER BY name").all(c.company, c.store);
    const person = (id) => { const x = userRow(Number(id)); if (!x || x.company_id !== c.company || x.store_id !== c.store || x.role !== 'staff') fail(404, 'We couldn’t find that person.'); return x; };
    if (p === '/api/path' && m === 'GET') { const u = needReader(c, req); return sendJson(res, 200, personPath(db, c.store, userRow(u.id) || u, pathCtx())); }
    // Staff pick their own job once; after that a manager changes it.
    if (p === '/api/path/jobs' && m === 'POST') {
      const u = needReader(c, req); const row = userRow(u.id);
      if (validJobs(JSON.parse(row?.jobs || '[]')).length && !canEdit(u)) fail(403, 'Ask a manager to change your job.');
      const jobs = validJobs((await readJson(req)).jobs);
      if (!jobs.length) fail(400, 'Pick your job.');
      db.prepare('UPDATE users SET jobs = ? WHERE id = ?').run(JSON.stringify(jobs), u.id);
      return sendJson(res, 200, personPath(db, c.store, userRow(u.id), pathCtx()));
    }
    // "Mark as Read" on a page in your path.
    if (p === '/api/path/read' && m === 'POST') {
      const u = needReader(c, req); const b = await readJson(req);
      const slug = String(b.slug || '');
      if (!pathCtx().slugs.has(slug)) fail(400, 'That page wasn’t found. Reload and try again.');
      if (b.done === false) db.prepare('DELETE FROM manual_reads WHERE user_id = ? AND slug = ?').run(u.id, 'page:' + slug);
      else db.prepare('INSERT OR IGNORE INTO manual_reads(user_id, slug, at) VALUES (?,?,?)').run(u.id, 'page:' + slug, now());
      return sendJson(res, 200, { ok: true });
    }
    if (p === '/api/path/team' && m === 'GET') {
      needUser(c, req); const ctx = pathCtx();
      return sendJson(res, 200, { jobs: JOBS, store: c.storeRow?.name || null, people: staffOf().map((x) => personSummary(db, c.store, x, ctx)) });
    }
    // Nov 11 (People, Figma 532:274): one person, everything a manager acts on in one place.
    const personFull = (x, ctx = pathCtx()) => {
      const { row, path } = personRow(db, c.store, x, ctx);
      const mine = quizResults(db, c.store).find((r) => r.device === 'u' + x.id);
      const quizzes = mine ? Object.entries(mine.quizzes).filter(([id]) => id !== 'pre-shift').map(([id, q]) => ({ id, title: q.title, best: q.best, total: q.total, attempts: q.attempts, lastAt: q.lastAt,
        passed: q.best >= passFor(q.total), signedOff: mine.signoffs[id] || null, signable: signable(db, c.store, id) })) : [];
      const quizAverage = quizzes.length ? Math.round((quizzes.reduce((n, q) => n + q.best / q.total, 0) / quizzes.length) * 100) : null;
      const certificates = certificatesFor(db, x, c.store, c.storeRow).map((z) => ({ key: z.key, title: z.title, earnedAt: z.earnedAt }));
      // Nov 16: Promote to Manager, on their People panel: owners, the Mise team (not Support), and managers for the staff
      // they manage (this panel only opens people in their scope). The server checks again in /api/team/:id/promote.
      const u = c.user;
      const canPromote = x.role === 'staff' && (u.role === 'owner' || u.role === 'manager' || (u.role === 'superadmin' && teamCan(u, 'change')));
      const inv = db.prepare('SELECT i.email, i.store_id, i.created_at, i.expires_at, s.name store_name FROM invites i LEFT JOIN stores s ON s.id = i.store_id WHERE i.user_id = ? AND i.used_at IS NULL AND i.expires_at > ? ORDER BY i.created_at DESC LIMIT 1').get(x.id, now());
      const promotion = inv ? { email: inv.email, storeId: inv.store_id ?? null, storeName: inv.store_name ?? null, createdAt: inv.created_at, expiresAt: inv.expires_at } : null;
      return { ...path, ...row, hasPin: !!x.pin_hash, emailSignIn: !!x.password_hash, createdAt: x.created_at, store: c.storeRow?.name || null, storeId: x.store_id ?? null, quizzes, quizAverage, certificates,
        email: canPromote ? x.email || null : null, canPromote, promotion: canPromote ? promotion : null, demo: !!c.user.demo,
        // Nov 24: a temporary password waiting (server/temppass.mjs)
        temporary: tempOut(activeTemp(db, x.id)) };
    };
    const pm = /^\/api\/path\/person\/(\d+)$/.exec(p);
    if (pm && m === 'GET') { needUser(c, req); const x = person(pm[1]); return sendJson(res, 200, personFull(x)); }
    if (pm && m === 'PATCH') {
      const u = needUser(c, req); const x = person(pm[1]); const b = await readJson(req);
      if (b.jobs !== undefined) {
        db.prepare('UPDATE users SET jobs = ? WHERE id = ?').run(JSON.stringify(validJobs(b.jobs)), x.id);
        // A new job swaps the path: asks for the old path's sign-offs go (finished steps carry over where they're shared).
        const moved = userRow(x.id);
        for (const r of db.prepare('SELECT key FROM signoff_requests WHERE user_id = ? AND store_id = ?').all(x.id, c.store)) if (!isPathSignoff(moved, r.key)) db.prepare('DELETE FROM signoff_requests WHERE user_id = ? AND store_id = ? AND key = ?').run(x.id, c.store, r.key);
      }
      if (b.startedOn !== undefined) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.startedOn))) fail(400, 'Pick a start date.');
        db.prepare('UPDATE users SET started_on = ? WHERE id = ?').run(String(b.startedOn), x.id);
      }
      audit(db, u.id, 'training path', `${x.name}: ${b.jobs !== undefined ? 'jobs ' + validJobs(b.jobs).join(', ') : ''}${b.startedOn ? ' started ' + b.startedOn : ''}`, c.company);
      return sendJson(res, 200, personFull(userRow(x.id)));
    }
    // Staff ask for a sign-off from My Path (a path sign-off step, or a program's practical); they can take it back.
    if (p === '/api/path/ask' && (m === 'POST' || m === 'DELETE')) {
      const u = needReader(c, req); const row = userRow(u.id); const key = String((await readJson(req)).key || '');
      if (!row || row.role !== 'staff' || row.store_id !== c.store) fail(403, 'Sign-offs are for staff.');
      if (!isPathSignoff(row, key)) fail(400, 'That step can’t be signed off.');
      if (m === 'POST') {
        if (db.prepare('SELECT 1 FROM signoffs WHERE device = ? AND quiz = ? AND store_id = ?').get('u' + u.id, key, c.store)) fail(409, 'That’s already signed off.');
        db.prepare('INSERT OR REPLACE INTO signoff_requests(user_id, store_id, company_id, key, at) VALUES (?,?,?,?,?)').run(u.id, c.store, c.company, key, now());
      } else db.prepare('DELETE FROM signoff_requests WHERE user_id = ? AND store_id = ? AND key = ?').run(u.id, c.store, key);
      return sendJson(res, 200, personPath(db, c.store, userRow(u.id), pathCtx()));
    }
    // Nov 25: a sous chef's line cooks and their open kitchen sign-offs (My Path → Sign Off Your Line Cooks).
    const crewFor = (me) => {
      const jobs = leadJobsOf(me); const ctx = pathCtx();
      const people = !jobs.length ? [] : staffOf().filter((x) => x.id !== me.id && validJobs(JSON.parse(x.jobs || '[]')).some((j) => jobs.includes(j))).map((x) => {
        const pp = personPath(db, c.store, x, ctx);
        const steps = pp.paths.filter((q) => jobs.includes(q.job)).flatMap((q) => q.stages.flatMap((st) => st.steps.filter((s) => s.kind === 'signoff' && !s.ack)
          .map((s) => ({ id: s.id, title: s.title, stage: st.title, done: s.done, at: s.at, by: s.by, mine: false, ask: s.ask && !s.ask.declinedAt ? s.ask.at : null }))));
        const mine = new Set(db.prepare('SELECT quiz FROM signoffs WHERE device = ? AND store_id = ? AND by_user = ?').all('u' + x.id, c.store, me.id).map((r) => r.quiz));
        for (const s of steps) s.mine = mine.has(s.id);
        return { id: x.id, name: x.name, steps };
      });
      return { jobs, people };
    };
    if (p === '/api/path/crew' && m === 'GET') { const u = needReader(c, req); return sendJson(res, 200, crewFor(userRow(u.id) || u)); }
    // Close a note from a manager on My Path.
    if (p === '/api/path/notes/seen' && m === 'POST') {
      const u = needReader(c, req); const id = Number((await readJson(req)).id);
      db.prepare('UPDATE notes SET seen_at = ? WHERE id = ? AND user_id = ? AND seen_at IS NULL').run(now(), id, u.id);
      return sendJson(res, 200, { ok: true });
    }
    // "Not Yet": the manager watched and it isn't there yet. The ask goes back to the person with an optional word why.
    if (p === '/api/path/not-yet' && m === 'POST') {
      const u = needUser(c, req); const b = await readJson(req); const x = person(b.userId); const key = String(b.key || '');
      const r = db.prepare('UPDATE signoff_requests SET declined_at = ?, declined_by = ?, note = ? WHERE user_id = ? AND store_id = ? AND key = ? AND declined_at IS NULL')
        .run(now(), u.id, str(b.note, 200) || null, x.id, c.store, key);
      if (!r.changes) fail(404, 'That sign-off isn’t waiting anymore.');
      audit(db, u.id, 'not yet', `${x.name} · ${key}`, c.company);
      return sendJson(res, 200, personFull(x));
    }
    // Give More Time: one step to a date the manager picks, or (no step) every late step to 3 days from today.
    if (p === '/api/path/more-time' && m === 'POST') {
      const u = needUser(c, req); const b = await readJson(req); const x = person(b.userId);
      const steps = pathSteps(personPath(db, c.store, x, pathCtx())).filter((s) => !s.done);
      const t = todayIso();
      let moves;
      if (b.step) {
        const s = steps.find((z) => z.id === String(b.step));
        if (!s) fail(400, 'That step isn’t open on their path.');
        const due = String(b.due || '');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || due < t || due > addDays(t, 90)) fail(400, 'Pick a date between today and three months out.');
        moves = [[s.id, due]];
      } else {
        moves = steps.filter((s) => s.late).map((s) => [s.id, addDays(t, 3)]);
        if (!moves.length) fail(400, 'Nothing on their path is late.');
      }
      const ins = db.prepare('INSERT OR REPLACE INTO path_due(user_id, store_id, company_id, step, due, by_user, at) VALUES (?,?,?,?,?,?,?)');
      for (const [step, due] of moves) ins.run(x.id, c.store, c.company, step, due, u.id, now());
      audit(db, u.id, 'more time', `${x.name} · ${moves.map(([s, d]) => `${s} → ${d}`).join(', ')}`, c.company);
      return sendJson(res, 200, personFull(x));
    }
    // Send a Reminder / Send Congrats: a note on their My Path (no email service yet, so it shows when they open the app).
    if ((p === '/api/path/remind' || p === '/api/path/congrats') && m === 'POST') {
      const u = needUser(c, req); const b = await readJson(req); const x = person(b.userId);
      const ctx = pathCtx();
      let body;
      if (p === '/api/path/remind') body = reminderText(personRow(db, c.store, x, ctx).row);
      else {
        const cert = certificatesFor(db, x, c.store, c.storeRow).find((z) => z.key === String(b.cert || ''));
        if (!cert) fail(400, 'That certificate isn’t theirs yet.');
        body = `Congrats on earning ${cert.title}.`;
      }
      addNote(db, { company: c.company, store: c.store, userId: x.id, by: u.id, kind: p === '/api/path/remind' ? 'reminder' : 'congrats', body });
      audit(db, u.id, p === '/api/path/remind' ? 'reminder' : 'congrats', x.name, c.company);
      return sendJson(res, 200, personFull(x, ctx));
    }
    // A manager signs off a path step (a sign-off, or a quiz they've watched someone know cold).
    // Nov 25: a sous chef (staff) signs off a line cook's steps too (leadCanSign in server/paths.mjs, the only rule for it).
    if (p === '/api/path/signoff' && (m === 'POST' || m === 'DELETE')) {
      const u = needReader(c, req); const b = await readJson(req);
      const key = String(b.key || '');
      if (!canEdit(u)) {
        const me = userRow(u.id); const x = userRow(Number(b.userId));
        if (!x || !leadCanSign(me, x, key) || x.company_id !== c.company || x.store_id !== c.store) fail(403, 'Only managers can do that.');
        const had = db.prepare('SELECT by_user FROM signoffs WHERE device = ? AND quiz = ? AND store_id = ?').get('u' + x.id, key, c.store);
        if (m === 'POST') {
          if (had) fail(409, 'That’s already signed off.');
          db.prepare('INSERT INTO signoffs(device,quiz,by_user,at,company_id,store_id) VALUES (?,?,?,?,?,?)').run('u' + x.id, key, u.id, now(), c.company, c.store);
          db.prepare('DELETE FROM signoff_requests WHERE user_id = ? AND store_id = ? AND key = ?').run(x.id, c.store, key);
        } else {
          // a sous chef takes back only their own sign-off; a manager's stays
          if (!had || had.by_user !== u.id) fail(403, 'Only the person who signed it off, or a manager, can undo it.');
          db.prepare('DELETE FROM signoffs WHERE device = ? AND quiz = ? AND store_id = ?').run('u' + x.id, key, c.store);
        }
        audit(db, u.id, m === 'POST' ? 'sign off' : 'undo sign off', `${x.name} · ${key} (as sous chef)`, c.company);
        return sendJson(res, 200, crewFor(me));
      }
      needUser(c, req);
      const x = person(b.userId);
      if (!isPathSignoff(x, key) && !signable(db, c.store, key) && !isInviteKey(key)) fail(400, 'That step can’t be signed off.');
      // Nov 12: inviting someone to a level by invitation (Master of the Bar). Managers and owners can already open it.
      if (isInviteKey(key) && x.role !== 'staff') fail(400, 'Managers and owners can already open that level.');
      // The Training Acknowledgment (Nov 11, a path step since Nov 12): the trainer signs off after the person has signed it
      if (m === 'POST' && key === ACK_KEY && !ackOf(db, x.id, c.store)) fail(400, `${x.name.split(/\s+/)[0]} hasn’t signed the acknowledgment yet.`);
      if (m === 'POST') {
        db.prepare('INSERT OR REPLACE INTO signoffs(device,quiz,by_user,at,company_id,store_id) VALUES (?,?,?,?,?,?)').run('u' + x.id, key, u.id, now(), c.company, c.store);
        db.prepare('DELETE FROM signoff_requests WHERE user_id = ? AND store_id = ? AND key = ?').run(x.id, c.store, key); // asked and answered
      } else db.prepare('DELETE FROM signoffs WHERE device = ? AND quiz = ? AND store_id = ?').run('u' + x.id, key, c.store);
      audit(db, u.id, isInviteKey(key) ? (m === 'POST' ? 'invite to level' : 'remove level invitation') : m === 'POST' ? 'sign off' : 'undo sign off', `${x.name} · ${key}`, c.company);
      return sendJson(res, 200, personFull(userRow(x.id)));
    }
  }
  /* ---- Team Chat (Nov 11, server/chat.mjs, Figma 580:670): one store's channels and direct messages ---- */
  if (p === '/api/chat' || p.startsWith('/api/chat/')) {
    needReader(c, req);
    const x = chat.chatCtx(db, c);
    // The sidebar's number, polled lightly on every page. Someone who isn't on this store's team just gets 0.
    // v2 (Nov 13): plus @mentions of you (the sidebar shows "@ N"), and the newest mention/DM/pre-shift note for the toast.
    if (p === '/api/chat/unread' && m === 'GET') return sendJson(res, 200, x ? { ...chat.unreadCounts(x), member: true, latest: chat.latestForToast(x) } : { count: 0, mentions: 0, member: false, latest: null });
    if (!x) fail(403, 'Team Chat is for the people who work at this store.');
    try {
      if (p === '/api/chat' && m === 'GET') return sendJson(res, 200, chat.roomList(x));
      if (p === '/api/chat/search' && m === 'GET') return sendJson(res, 200, { results: chat.search(x, url.searchParams.get('q')) });
      // v2 (Nov 13, Figma 27b): Home's "Waiting for you" card, the rail's Mentions and Pinned, Mark All Read.
      if (p === '/api/chat/summary' && m === 'GET') return sendJson(res, 200, chat.summary(x));
      if (p === '/api/chat/mentions' && m === 'GET') return sendJson(res, 200, { results: chat.mentionsList(x) });
      if (p === '/api/chat/pinned' && m === 'GET') return sendJson(res, 200, { results: chat.pinnedList(x) });
      if (p === '/api/chat/read-all' && m === 'POST') return sendJson(res, 200, chat.readAll(x));
      // Send to Team: the card a page (anyone) or a person (managers, this store's staff) makes, before it's sent.
      if (p === '/api/chat/card' && m === 'GET') {
        if (url.searchParams.get('person')) return sendJson(res, 200, { type: 'person', card: chat.personCard(x, url.searchParams.get('person')) });
        const card = chat.pageCard(db, x.storeRow, url.searchParams.get('page'), x.user);
        if (!card) fail(404, 'That page isn’t in the book.');
        return sendJson(res, 200, { type: 'page', card });
      }
      // A photo for a message. Uploads are off in the demo (demoBlocks).
      if (p === '/api/chat/photo' && m === 'POST') {
        const mime = String(req.headers['content-type'] || '').split(';')[0].trim();
        if (!/^image\/(jpeg|png|webp|gif|heic|heif)$/.test(mime)) fail(415, 'Send a photo (JPG, PNG or WebP).');
        if (Number(req.headers['content-length'] || 0) > chat.PHOTO_MAX) fail(413, 'That photo is over 15 MB.');
        const buf = await new Promise((resolve, reject) => {
          const parts = []; let size = 0;
          req.on('data', (d) => { size += d.length; if (size > chat.PHOTO_MAX) { reject(new HttpError(413, 'That photo is over 15 MB.')); req.destroy(); } else parts.push(d); });
          req.on('end', () => resolve(Buffer.concat(parts))); req.on('error', reject);
        });
        if (!buf.length) fail(400, 'That photo was empty.');
        needRoom(c.company, 2 * 1024 * 1024); // saved as a JPEG no bigger than 1600 px: well under 2 MB
        return sendJson(res, 200, { url: await chat.savePhoto(buf) });
      }
      const rm = /^\/api\/chat\/room\/([a-z0-9-]{2,40})(?:\/(messages|read|typing|mute))?$/.exec(p);
      if (rm) {
        const room = chat.resolveRoom(x, rm[1], { create: true });
        if (!rm[2] && m === 'GET') {
          const before = url.searchParams.get('before');
          if (!before && url.searchParams.get('rev') !== null && Number(url.searchParams.get('rev')) === room.rev) return sendJson(res, 200, { same: true, rev: room.rev, typing: chat.typingIn(x, room) });
          return sendJson(res, 200, chat.roomDetail(x, room, { before }));
        }
        if (rm[2] === 'messages' && m === 'POST') {
          const id = chat.postMessage(x, room, await readJson(req, 20_000));
          return sendJson(res, 200, { id, ...chat.roomDetail(x, db.prepare('SELECT * FROM chat_rooms WHERE id = ?').get(room.id)) });
        }
        if (rm[2] === 'read' && m === 'POST') { chat.markRead(x, room, (await readJson(req, 2000)).last); return sendJson(res, 200, { unread: chat.unreadTotal(x) }); }
        // "typing…" (v2): a ping every few seconds while someone types; it lapses after 5 s. Nothing is stored.
        if (rm[2] === 'typing' && (m === 'POST' || m === 'DELETE')) { chat.setTyping(x, room, m === 'POST'); return sendJson(res, 200, { ok: true }); }
        if (rm[2] === 'mute' && (m === 'POST' || m === 'DELETE')) { chat.setMute(x, room, m === 'POST'); return sendJson(res, 200, { muted: m === 'POST', ...chat.unreadCounts(x) }); }
      }
      const mm = /^\/api\/chat\/message\/(\d+)(?:\/(react|pin|got-it|thread|unread))?$/.exec(p);
      if (mm) {
        let room;
        // A thread (v2): the message, its replies, and (POST) a reply in it, which can go to the channel too.
        if (mm[2] === 'thread' && m === 'GET') return sendJson(res, 200, chat.threadDetail(x, mm[1]));
        if (mm[2] === 'thread' && m === 'POST') {
          const b = await readJson(req, 20_000);
          const t = chat.threadDetail(x, mm[1]);
          const id = chat.postMessage(x, chat.resolveRoom(x, t.room.key, { create: false }), { ...b, threadId: t.parent.id });
          return sendJson(res, 200, { id, ...chat.threadDetail(x, t.parent.id) });
        }
        if (mm[2] === 'unread' && m === 'POST') { chat.markUnread(x, mm[1]); return sendJson(res, 200, chat.unreadCounts(x)); }
        if (!mm[2] && m === 'DELETE') {
          const own = db.prepare('SELECT user_id FROM chat_messages WHERE id = ?').get(Number(mm[1]))?.user_id === x.me.id;
          room = chat.removeMessage(x, mm[1]);
          if (!own) audit(db, x.me.id, 'chat remove', `message ${mm[1]}`, c.company);
        } else if (mm[2] === 'react' && m === 'POST') {
          const b = await readJson(req, 2000);
          room = chat.react(x, mm[1], String(b.emoji || ''));
          // a reaction in a thread answers with the thread
          if (b.thread) return sendJson(res, 200, chat.threadDetail(x, b.thread));
        }
        else if (mm[2] === 'pin' && (m === 'POST' || m === 'DELETE')) room = chat.pin(x, mm[1], m === 'POST');
        else if (mm[2] === 'got-it' && (m === 'POST' || m === 'DELETE')) room = chat.gotIt(x, mm[1], m === 'POST');
        if (room) return sendJson(res, 200, chat.roomDetail(x, db.prepare('SELECT * FROM chat_rooms WHERE id = ?').get(room.id)));
      }
    } catch (e) { if (e instanceof chat.ChatError) fail(e.status, e.message); throw e; }
    fail(404, 'Not found.');
  }
  /* ---- Tip Tracker (Nov 25, server/tips.mjs, Figma 09 · Idea Board → 52): private to each person ---- */
  // /api/tips…       the signed-in person's own shifts, tips and owed items. Only ever theirs (WHERE user_id = them).
  // /api/tips/team…  Owed to Staff: that store's managers and owners see and settle owed items, never tips.
  // Closed while a super admin is signed in as someone (server/tips.mjs needOwnTips, needManagerView).
  if (p === '/api/tips' || p.startsWith('/api/tips/')) {
    try {
      if (p === '/api/tips/team' || p.startsWith('/api/tips/team/')) {
        const u = tips.needManagerView(c.user, c.storeRow);
        if (p === '/api/tips/team' && m === 'GET') return sendJson(res, 200, tips.teamOwed(db, u, c.storeRow));
        const tm = /^\/api\/tips\/team\/(\d+)\/settle$/.exec(p);
        if (tm && m === 'POST') { tips.settleForTeam(db, u, c.storeRow, tm[1], await readJson(req, 4000)); return sendJson(res, 200, tips.teamOwed(db, u, c.storeRow)); }
        fail(404, 'Not found.');
      }
      const u = tips.needOwnTips(c.user);
      const q = url.searchParams;
      if (p === '/api/tips' && m === 'GET') return sendJson(res, 200, tips.tipsPage(db, u, { view: q.get('view'), at: q.get('at') }));
      if (p === '/api/tips/year' && m === 'GET') return sendJson(res, 200, tipYear.yearPage(db, u, { year: q.get('year') }));
      if (p === '/api/tips/year' && m === 'PATCH') return sendJson(res, 200, tipYear.saveSettings(db, u, await readJson(req, 4000)));
      if (p === '/api/tips/shifts' && m === 'POST') return sendJson(res, 200, tips.logShift(db, u, c.store, await readJson(req, 8000)));
      const sm = /^\/api\/tips\/shifts\/(\d+)$/.exec(p);
      if (sm && m === 'GET') return sendJson(res, 200, tips.shiftDetail(db, u, sm[1]));
      if (sm && m === 'PATCH') { tips.editShift(db, u, sm[1], await readJson(req, 8000)); return sendJson(res, 200, tips.shiftDetail(db, u, sm[1])); }
      if (sm && m === 'DELETE') { tips.deleteShift(db, u, sm[1]); return sendJson(res, 200, { ok: true }); }
      // Dec 18: Download My Tips (a ZIP) and Delete My Tips (type DELETE), the person's own only
      if (p === '/api/tips/export' && m === 'GET') { const f = tips.exportMine(db, u, zip); res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${f.name}"`, 'Cache-Control': 'no-store' }); return res.end(f.data); }
      if (p === '/api/tips/delete-mine' && m === 'POST') return sendJson(res, 200, tips.deleteMine(db, u, await readJson(req, 2000)));
      if (p === '/api/tips/owed' && m === 'GET') return sendJson(res, 200, tips.myOwed(db, u));
      if (p === '/api/tips/owed' && m === 'POST') return sendJson(res, 200, { id: tips.addOwed(db, u, c.store, await readJson(req, 8000)) });
      const om = /^\/api\/tips\/owed\/(\d+)(\/settle)?$/.exec(p);
      if (om && !om[2] && m === 'GET') return sendJson(res, 200, tips.owedDetail(db, u, om[1]));
      if (om && !om[2] && m === 'PATCH') { tips.editOwed(db, u, om[1], await readJson(req, 8000)); return sendJson(res, 200, tips.owedDetail(db, u, om[1])); }
      if (om && !om[2] && m === 'DELETE') { tips.deleteOwed(db, u, om[1]); return sendJson(res, 200, { ok: true }); }
      if (om?.[2] && m === 'POST') { tips.settleOwn(db, u, om[1], await readJson(req, 4000)); return sendJson(res, 200, tips.owedDetail(db, u, om[1])); }
    } catch (e) { if (e instanceof tips.TipError) fail(e.status, e.message); throw e; }
    fail(404, 'Not found.');
  }

  /* ---- Prep tracker (Nov 12, server/prep.mjs, Figma 09 · Proposals → 31): juices, syrups and garnishes ---- */
  // Everyone at the store reads Today. Bartenders, managers and owners count and log (prep.canLog); managers and owners edit.
  // Nov 12 (31b): POST /api/prep/count saves the shift count; the Used Up route is gone (Used comes from the count).
  if (p === '/api/prep' || p.startsWith('/api/prep/')) {
    const u = needReader(c, req);
    if (!c.storeRow) fail(400, 'Pick a store to work in first.');
    const x = { company: c.company, store: c.store, storeRow: c.storeRow };
    const logger = () => { if (!prep.canLog(u)) fail(403, 'The bar team and managers log prep. Ask your manager if that should be you.'); };
    const manager = () => { if (!prep.canManage(u)) fail(403, 'Only managers can change prep items and pars.'); };
    try {
      if (p === '/api/prep' && m === 'GET') return sendJson(res, 200, prep.today(db, c.storeRow, u));
      if (p === '/api/prep/count' && m === 'GET') return sendJson(res, 200, prep.countSheet(db, c.storeRow, u));
      if (p === '/api/prep/count' && m === 'POST') { logger(); prep.saveCount(db, x, u, await readJson(req, 100_000)); return sendJson(res, 200, prep.today(db, c.storeRow, u)); }
      const im = /^\/api\/prep\/items\/(\d+)(?:\/(suggestion|archive|restore|ranout))?$/.exec(p);
      if (im && !im[2] && m === 'GET') { const d = prep.itemDetail(db, c.storeRow, u, im[1]); if (!d) fail(404, 'That prep item isn’t here.'); return sendJson(res, 200, d); }
      if (im && !im[2] && m === 'PATCH') { manager(); prep.saveItem(db, x, u, Number(im[1]), await readJson(req, 20_000)); return sendJson(res, 200, prep.itemDetail(db, c.storeRow, u, im[1])); }
      if (p === '/api/prep/items' && m === 'POST') { manager(); const id = prep.saveItem(db, x, u, null, await readJson(req, 20_000)); return sendJson(res, 200, { id }); }
      if (im?.[2] === 'suggestion' && m === 'POST') { manager(); prep.answerSuggestion(db, x, u, im[1], await readJson(req)); return sendJson(res, 200, prep.itemDetail(db, c.storeRow, u, im[1])); }
      if ((im?.[2] === 'archive' || im?.[2] === 'restore') && m === 'POST') { manager(); prep.archiveItem(db, x, u, im[1], im[2] === 'archive'); return sendJson(res, 200, { ok: true }); }
      if (im?.[2] === 'ranout' && m === 'POST') { logger(); prep.ranOut(db, x, u, im[1], (await readJson(req)).note); return sendJson(res, 200, { ok: true }); }
      if (p === '/api/prep/batches' && m === 'POST') { logger(); return sendJson(res, 200, prep.logBatch(db, x, u, await readJson(req))); }
      if (p === '/api/prep/waste' && m === 'POST') { logger(); prep.logWaste(db, x, u, await readJson(req)); return sendJson(res, 200, { ok: true }); }
      if (p === '/api/prep/report' && m === 'GET') {
        manager();
        const q = url.searchParams;
        return sendJson(res, 200, prep.report(db, c.storeRow, { range: q.get('range') || 'week', at: q.get('at') || undefined, series: q.get('series') || '' }));
      }
      if (p === '/api/prep/report/send' && m === 'POST') { manager(); return sendJson(res, 200, prep.sendSummary(db, c, u, await readJson(req, 20_000))); }
      if (p === '/api/prep/weekly' && m === 'PUT') { manager(); return sendJson(res, 200, prep.setWeekly(db, x, u, !!(await readJson(req)).on)); }
    } catch (e) { if (e instanceof prep.PrepError) fail(e.status, e.message); throw e; }
    fail(404, 'Not found.');
  }
  /* ---- Manager home + People (Nov 11, server/team.mjs): the team in the store you're working in ---- */
  // The count beside Sign-offs in the sidebar: asks still waiting in this store.
  if (p === '/api/manager/signoffs/count' && m === 'GET') {
    needUser(c, req);
    const n = c.store ? db.prepare(`SELECT COUNT(*) n FROM signoff_requests r JOIN users u ON u.id = r.user_id WHERE r.store_id = ? AND r.declined_at IS NULL
      AND u.deleted_at IS NULL AND u.role = 'staff' AND u.store_id = r.store_id
      AND NOT EXISTS (SELECT 1 FROM signoffs s WHERE s.device = 'u' || r.user_id AND s.quiz = r.key AND s.store_id = r.store_id)`).get(c.store).n : 0;
    return sendJson(res, 200, { count: n });
  }
  if ((p === '/api/manager/team' || p === '/api/manager/home') && m === 'GET') {
    const u = needUser(c, req);
    if (!c.storeRow) fail(400, 'Pick a store to work in first.');
    const ctx = pathCtxFor(db, c.storeRow, c.user);
    const rows = teamRows(db, c.company, c.storeRow, ctx);
    const co = db.prepare('SELECT * FROM companies WHERE id = ?').get(c.company);
    const out = { store: c.storeRow.name, company: co?.name || null, joinCode: co?.join_code || (c.user.demo ? 'DEMO' : null), link: linkOf(co), you: u.name, jobs: JOBS,
      people: rows.map((r) => r.row), signoffs: signoffQueue(rows) };
    if (p === '/api/manager/home') Object.assign(out, {
      certificates: newCertificates(db, rows, c.storeRow), quizzes: quizWeek(db, c.store), edits: lastEdits(db, c.company, c.store), book: bookTiles(db, c.storeRow, c.user),
      // Nov 25 (section 48): a company that signed itself up gets the Get Ready checklist until it's done (server/signup.mjs)
      getReady: getReady(db, { co, store: c.storeRow, link: linkOf(co) }),
    });
    return sendJson(res, 200, out);
  }
  if (p === '/api/quiz/signoff' && (m === 'POST' || m === 'DELETE')) {
    const u = needUser(c, req);
    const b = await readJson(req);
    const dev = String(b.device || ''), quiz = String(b.quiz || '');
    if (!/^[A-Za-z0-9_-]{2,64}$/.test(dev) || !signable(db, c.store, quiz)) fail(400, 'Missing person or quiz.');
    const who = db.prepare('SELECT name FROM quiz_attempts WHERE device = ? AND store_id = ? ORDER BY id DESC LIMIT 1').get(dev, c.store);
    if (!who) fail(404, 'We couldn’t find that person.');
    if (m === 'POST') db.prepare('INSERT OR REPLACE INTO signoffs(device,quiz,by_user,at,company_id,store_id) VALUES (?,?,?,?,?,?)').run(dev, quiz, u.id, now(), c.company, c.store);
    else db.prepare('DELETE FROM signoffs WHERE device = ? AND quiz = ? AND store_id = ?').run(dev, quiz, c.store);
    audit(db, u.id, m === 'POST' ? 'sign off' : 'undo sign off', `${who.name} · ${titleFor(db, c.store, quiz)}`, c.company);
    return sendJson(res, 200, { ok: true });
  }

  /* content */
  if (p === '/api/index' && m === 'GET') {
    needBook(c, req);
    const list = inStore(c, () => fullIndex(db));
    return sendJson(res, 200, list, {}, isCachedIndex(list) ? indexBytes(list) : null);
  }
  if (p === '/api/counts' && m === 'GET') { needBook(c, req); return sendJson(res, 200, inStore(c, () => sidebarCounts(db))); }
  if (parts[1] === 'page' && parts[2] && m === 'GET') {
    needBook(c, req);
    const page = inStore(c, () => assemble(db, parts[2]));
    if (!page) fail(404, 'We couldn’t find that page.');
    return sendJson(res, 200, page);
  }
  /* CMS: collections and their pages */
  if (p === '/api/collections' && m === 'GET') {
    needEditor(c, req);
    const counts = Object.fromEntries(Object.keys(COLLECTIONS).map((id) => [id, listEntries(db, id, SHARED.has(id) ? null : c.store).length]));
    const schemas = publicSchemas();
    const gc = schemas.classic.fields.find((f) => f.key === 'glassCard');
    if (gc) gc.options = glassTitles();
    // Nov 11: a company outside Baldwin Restaurant Group doesn't get the group's own menu sections to pick from.
    if (notBrg(c)) {
      const keep = (list) => list.filter((o) => !BALDWIN_SECTIONS.has(o)); // copies: the schemas share their field objects
      schemas.house = { ...schemas.house, group: { ...schemas.house.group, values: keep(schemas.house.group.values) },
        fields: schemas.house.fields.map((f) => (f.key === 'menuSection' ? { ...f, options: keep(f.options) } : f)) };
    }
    // Nov 17: a store's form offers The Baldwin's courses and cocktail sections plus the ones its own menu uses (Testa
    // Barra's "Bone-Ins & Such" doesn't show up in The Baldwin's course list).
    const narrow = (col, key, base) => {
      const used = new Set(listEntries(db, col, c.store).map((e) => e.data[key]));
      const keep = (list) => list.filter((o) => base.includes(o) || used.has(o));
      schemas[col] = { ...schemas[col], group: { ...schemas[col].group, values: keep(schemas[col].group.values) }, fields: schemas[col].fields.map((f) => (f.key === key ? { ...f, options: keep(f.options) } : f)) };
    };
    narrow('recipe', 'course', BASE_COURSES); narrow('house', 'menuSection', BASE_SECTIONS);
    return sendJson(res, 200, { collections: schemas, counts });
  }
  if (p === '/api/entries' && m === 'GET') {
    needEditor(c, req);
    const col = url.searchParams.get('collection');
    if (!COLLECTIONS[col]) fail(400, 'Unknown collection.');
    if (url.searchParams.get('archived')) return sendJson(res, 200, { entries: listArchived(db, col, SHARED.has(col) ? null : c.store) });
    const list = inStore(c, () => ordered(db, col));
    // Shared classics carry The Baldwin's notes about its own builds; a company outside the group doesn't see them.
    if (col === 'classic' && notBrg(c)) return sendJson(res, 200, { entries: list.map((e) => (/Baldwin/.test(e.data.specNote || '') ? { ...e, data: { ...e.data, specNote: '' } } : e)) });
    return sendJson(res, 200, { entries: list });
  }
  // Archived (Nov 12): everything taken out of this store's book, by type, with who archived it, ready to restore.
  // Classics are the shared library's, so only a super admin sees (and restores) them.
  if (p === '/api/archived' && m === 'GET') {
    const u = needEditor(c, req);
    const groups = archivedList(db, c.store, (col) => canOpen(u, `/admin/pages/${col}/new`));
    // Nov 12: the Prep tracker's items, before Videos and Photos
    groups.splice(groups.findIndex((g) => g.id === 'media'), 0, { id: 'prep', label: 'Prep items', items: prep.archivedItems(db, c.store) });
    return sendJson(res, 200, { groups });
  }
  if (p === '/api/archived/restore' && m === 'POST') {
    const u = needEditor(c, req);
    const b = await readJson(req);
    if (b.group === 'media') {
      const r = db.prepare('UPDATE media SET archived_at = NULL, archived_by = NULL WHERE store_id = ? AND archived_at IS NOT NULL').run(c.store);
      audit(db, u.id, 'restore media', `${r.changes} archived`, c.company);
      return sendJson(res, 200, { ok: true, restored: r.changes });
    }
    if (b.group === 'prep') {
      const list = prep.archivedItems(db, c.store);
      let n = 0;
      for (const it of list) { try { prep.archiveItem(db, { company: c.company, store: c.store }, u, it.id, false); n++; } catch (e) { if (!(e instanceof prep.PrepError)) throw e; } }
      return sendJson(res, 200, { ok: true, restored: n });
    }
    if (!ARCHIVE_GROUPS.some((g) => g.col === b.group)) fail(400, 'Unknown group.');
    if (SHARED.has(b.group)) needLibrary(c, req);
    const list = listArchived(db, b.group, SHARED.has(b.group) ? null : c.store);
    for (const e of list) restoreEntry(db, e.id);
    audit(db, u.id, 'restore ' + b.group, `${list.length} archived`, c.company);
    return sendJson(res, 200, { ok: true, restored: list.length });
  }
  // The group's kitchen: dishes every store in the company can put on its menu.
  if (p === '/api/library' && m === 'GET') {
    needEditor(c, req);
    const col = url.searchParams.get('collection');
    if (!LOCAL_KEYS[col]) fail(400, 'Unknown collection.');
    return sendJson(res, 200, { entries: libraryList(db, col, c.company, c.store) });
  }
  if (p === '/api/entries' && m === 'POST') {
    const b = await readJson(req);
    if (!COLLECTIONS[b.collection]) fail(400, 'Unknown collection.');
    const u = SHARED.has(b.collection) ? needLibrary(c, req) : needEditor(c, req);
    const libraryId = Number(b.libraryId) || null;
    if (!libraryId && !str(b.data?.name, 120)) fail(400, 'Give it a name.');
    if (libraryId && db.prepare("SELECT 1 FROM entries WHERE collection = ? AND store_id = ? AND archived_at IS NULL AND json_extract(data, '$.libraryId') = ?").get(b.collection, c.store, libraryId)) fail(409, 'That dish is already on your menu.');
    // Shared entries live under store 1; a store's own entries live under that store.
    let e;
    try { e = SHARED.has(b.collection) ? createEntry(db, b.collection, b.data, u.id) : createEntry(db, b.collection, b.data || {}, u.id, c.store, c.company, { libraryId, share: b.share !== false }); }
    catch (err) { fail(err.status || 400, err.message); }
    audit(db, u.id, 'add ' + b.collection, e.data.name, c.company);
    return sendJson(res, 200, e);
  }
  if (parts[1] === 'entries' && parts[2]) {
    needEditor(c, req);
    const e = getEntry(db, Number(parts[2]));
    const shared = e && SHARED.has(e.collection);
    // Another store's entry doesn't exist here.
    if (!e || (!shared && e.storeId !== c.store)) fail(404, 'We couldn’t find that page.');
    if (m === 'GET') return sendJson(res, 200, e.library ? { ...e, sharedWith: sharedWith(db, e), storeName: db.prepare('SELECT name FROM stores WHERE id = ?').get(c.store)?.name } : e);
    const u = shared ? needLibrary(c, req) : needEditor(c, req);
    // Edit Mode (Nov 11): only the fields changed on the page. They're laid over the saved record, then cleaned and saved
    // the same way as the admin form, so lists, quizzes and search follow.
    if (m === 'PATCH') {
      const b = await readJson(req);
      const changes = b.changes && typeof b.changes === 'object' && !Array.isArray(b.changes) ? b.changes : null;
      if (!changes || !Object.keys(changes).length) fail(400, 'Nothing to save.');
      const keys = new Set(COLLECTIONS[e.collection].fields.map((f) => f.key));
      const bad = Object.keys(changes).find((k) => !keys.has(k));
      if (bad) fail(400, 'That can’t be changed here.');
      if (e.archivedAt) fail(409, 'This page is archived. Restore it from Archived first.');
      const data = { ...e.data, ...changes };
      delete data.libraryId;
      if (!str(data.name, 120)) fail(400, 'Give it a name.');
      const out = updateEntry(db, e.id, data, u.id, b.scope === 'store' ? 'store' : 'group');
      audit(db, u.id, 'edit ' + e.collection, out.data.name, c.company); // the plain name: "Your last edits" opens it by name
      return sendJson(res, 200, out);
    }
    if (m === 'PUT') {
      const b = await readJson(req);
      if (!str(b.data?.name, 120)) fail(400, 'Give it a name.');
      const out = updateEntry(db, e.id, b.data, u.id, b.scope === 'store' ? 'store' : 'group');
      audit(db, u.id, 'edit ' + e.collection, out.data.name, c.company);
      return sendJson(res, 200, out);
    }
    // "Delete" archives: the page leaves the book and every list, and can be restored (Tommy, Oct 28).
    if (m === 'DELETE') {
      archiveEntry(db, e.id, u.id);
      audit(db, u.id, 'archive ' + e.collection, e.data.name, c.company);
      return sendJson(res, 200, { ok: true, archived: true });
    }
    if (m === 'POST' && parts[3] === 'restore') {
      const out = restoreEntry(db, e.id);
      audit(db, u.id, 'restore ' + e.collection, e.data.name, c.company);
      return sendJson(res, 200, out);
    }
    if (m === 'POST' && parts[3] === 'move') {
      const b = await readJson(req);
      return sendJson(res, 200, moveEntry(db, e.id, Number(b.dir) < 0 ? -1 : 1));
    }
  }

  /* wine videos: "Learn more about …" on wine pages, and wines on the list */
  /* Floor Plan: tonight's sections. Everyone reads them; a signed-in manager fills them in before line-up. */
  if (p === '/api/sections' && m === 'GET') {
    needReader(c, req);
    const day = restaurantDay();
    const rows = db.prepare('SELECT slot, name FROM sections WHERE day = ? AND store_id = ?').all(day, c.store);
    return sendJson(res, 200, { day, names: Object.fromEntries(rows.map((r) => [r.slot, r.name])) });
  }
  if (p === '/api/sections' && m === 'PUT') {
    const u = needUser(c, req);
    const b = await readJson(req);
    const slot = str(b.slot, 40), name = str(b.name, 60).trim();
    // Dec 18: a store's own floor plan names its own sections (server/ownpages.mjs); the designed books keep theirs
    if (!/^(Servers|Bar|Support) \d$/.test(slot) && !floorSectionNames(db, c.store).includes(slot)) fail(400, 'We couldn’t find that section.');
    const day = restaurantDay();
    if (name) db.prepare('INSERT OR REPLACE INTO sections(company_id,store_id,day,slot,name,by_user,at) VALUES (?,?,?,?,?,?,?)').run(c.company, c.store, day, slot, name, u.id, now());
    else db.prepare('DELETE FROM sections WHERE store_id = ? AND day = ? AND slot = ?').run(c.store, day, slot);
    audit(db, u.id, 'set section', `${day} · ${slot} · ${name || 'Unassigned'}`, c.company);
    return sendJson(res, 200, { ok: true, day, slot, name });
  }
  /* Our Story (Dec 17, Idea Board 57): a store's own, written by its managers on the page (server/ownpages.mjs). The
   * Baldwin's designed book keeps its own Our Story (part of its book), so only the other stores write theirs here. */
  if (p === '/api/own/our-story' && m === 'GET') {
    needReader(c, req);
    return sendJson(res, 200, { story: ownPage(db, c.store, 'our-story') });
  }
  if (p === '/api/own/our-story' && m === 'PUT') {
    const u = needUser(c, req);
    if (c.storeRow?.book_ready) fail(409, 'This store’s Our Story is part of its designed book. Write to us to change it.');
    const b = await readJson(req, 40_000);
    let story;
    try { story = cleanStory(db, c.company, b?.story || {}); } catch (e) { fail(400, e.message); }
    const saved = saveStory(db, { companyId: c.company, storeId: c.store, userId: u.id }, story);
    audit(db, u.id, saved ? 'saved our story' : 'cleared our story', `${c.storeRow?.name || 'Store'}${saved?.headline ? ' · ' + saved.headline : ''}`, c.company);
    return sendJson(res, 200, { story: saved });
  }
  /* The Floor Plan (Dec 18, Idea Board 57 B): a store's own plan photo, its tables and sections (server/ownpages.mjs) */
  if (p === '/api/own/floor-plan' && m === 'GET') {
    needReader(c, req);
    return sendJson(res, 200, { floor: ownPage(db, c.store, 'floor-plan') });
  }
  if (p === '/api/own/floor-plan' && m === 'PUT') {
    const u = needUser(c, req);
    if (c.storeRow?.book_ready) fail(409, 'This store’s Floor Plan is part of its designed book. Write to us to change it.');
    const b = await readJson(req, 200_000);
    let floor;
    try { floor = await cleanFloor(db, c.company, b?.floor || {}, { mediaDir: MEDIA_DIR, size: async (f) => (await import('sharp')).default(f).metadata() }); } catch (e) { fail(400, e.message); }
    const saved = saveOwn(db, { companyId: c.company, storeId: c.store, userId: u.id }, 'floor-plan', floor, hasFloor);
    audit(db, u.id, saved ? 'saved floor plan' : 'cleared floor plan', `${c.storeRow?.name || 'Store'}${saved ? ` · ${saved.tables.length} tables in ${saved.sections.length} sections` : ''}`, c.company);
    return sendJson(res, 200, { floor: saved });
  }
  /* Billing (Dec 18, server/billing.mjs): built switched off until the Stripe variables are set. Owners only. */
  if (p === '/api/billing' && m === 'GET') { needOwner(c, req); return sendJson(res, 200, await billingFor(db, c.company)); }
  if ((p === '/api/billing/checkout' || p === '/api/billing/portal') && m === 'POST') {
    const u = needOwner(c, req);
    if (u.impersonator_id) fail(403, 'Billing stays with the owner, even in a support view.');
    try {
      const b = await readJson(req, 2000);
      const url2 = p.endsWith('checkout') ? await startCheckout(db, { companyId: c.company, user: u, plan: String(b.plan || ''), appUrl: APP_URL }) : await portalUrl(db, { companyId: c.company, appUrl: APP_URL });
      audit(db, u.id, p.endsWith('checkout') ? 'billing: opened checkout' : 'billing: opened portal', String(b.plan || ''), c.company);
      return sendJson(res, 200, { url: url2 });
    } catch (e) { if (e.status) fail(e.status, e.message); throw e; }
  }
  if (p === '/api/stripe/webhook' && m === 'POST') {
    const raw = await new Promise((resolve, reject) => { const ch = []; let n = 0; req.on('data', (d) => { n += d.length; if (n > 1_000_000) { reject(new HttpError(413, 'Too large.')); req.destroy(); } else ch.push(d); }); req.on('end', () => resolve(Buffer.concat(ch).toString('utf8'))); req.on('error', reject); });
    if (!verifySignature(raw, req.headers['stripe-signature'])) fail(400, 'Bad signature.');
    let ev; try { ev = JSON.parse(raw); } catch { fail(400, 'Not JSON.'); }
    const done = applyEvent(db, ev);
    if (done) audit(db, null, 'super: billing', `${done.what}`, done.company);
    return sendJson(res, 200, { received: true });
  }
  if (p === '/api/wine-videos' && m === 'GET') {
    const u = needEditor(c, req);
    const vids = wineVideos(db);
    // Managers see the wines on their own list; the grape and region pages are the shared library (super admins).
    const shows = (g) => (g.label === 'Wines on our list' ? !!c.storeRow?.book_ready : u.role === 'superadmin');
    const groups = wineTargets(baseIndex(), basePage).filter(shows).map((g) => ({ ...g, items: g.items.map((it) => ({ ...it, ...(vids.get(it.key) || { video: null, note: '' }) })) }));
    return sendJson(res, 200, { groups });
  }
  if (p === '/api/wine-videos' && m === 'PUT') {
    const b = await readJson(req);
    // Grape and region pages are the shared library (Mise HQ); "Wines on our list" are the store's own.
    const own = String(b.key || '').startsWith('wine:');
    const u = own ? needEditor(c, req) : needLibrary(c, req);
    if (own && !c.storeRow?.book_ready) fail(400, 'We couldn’t find that wine page.');
    const target = wineTargets(baseIndex(), basePage).flatMap((g) => g.items).find((it) => it.key === b.key);
    if (!target) fail(400, 'We couldn’t find that wine page.');
    const video = b.video ? media(b.video) : null;
    if (b.video && !video) fail(400, 'That video can’t be used. Pick it again from the library.');
    setWineVideo(db, target.key, video, str(b.note, 400), u.id, own ? { company: c.company, store: c.store } : null);
    audit(db, u.id, video ? 'set wine video' : 'remove wine video', target.name, c.company);
    return sendJson(res, 200, { ok: true, video, note: video ? str(b.note, 400) : '' });
  }

  /* Bottle scanner (admin): photo → just the bottle, on the Wine Book beige → a media file.
   * In a demo (Nov 12) it works the same, within DEMO_SCAN; what it saves stays in that demo's folder. */
  if (p === '/api/scan/ready' && m === 'POST') {
    const u = needEditor(c, req);
    warmScanner();
    const dm = demoMediaOf(db, u.company_id);
    if (!dm) return sendJson(res, 200, { ok: true });
    const key = dm.slice(5);
    const left = (lim, n) => Math.max(0, n - db.prepare('SELECT COUNT(*) n FROM limits WHERE name = ? AND key = ? AND at > ?').get(lim.name, key, Date.now() - lim.windowMs).n);
    return sendJson(res, 200, { ok: true, demo: { scans: DEMO_SCAN.scans, saves: DEMO_SCAN.saves, scansLeft: left(demoScans, DEMO_SCAN.scans), savesLeft: Math.max(0, DEMO_SCAN.saves - demoSaves(c.company)),
      cuts: DEMO_SCAN.cuts, cutsLeft: left(demoCuts, DEMO_SCAN.cuts) } });
  }
  if (p === '/api/scan' && m === 'POST') {
    const u = needEditor(c, req);
    const dm = demoMediaOf(db, u.company_id), ip = clientIp(req);
    const mime = String(req.headers['content-type'] || '').split(';')[0].trim();
    if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(mime)) fail(415, 'Take a photo, or upload a JPG, PNG or WebP.');
    if (dm) {
      if (!demoScans.check(dm.slice(5))) fail(429, `This demo has read its ${DEMO_SCAN.scans} photos. Refresh the page for a fresh demo.`);
      if (!demoScanIp.check(ip)) fail(429, 'Too many scans from here. Try again in an hour.');
    }
    const max = dm ? DEMO_SCAN.bytes : 25e6;
    if (Number(req.headers['content-length'] || 0) > max) fail(413, `That photo is over ${max / 1e6} MB.`);
    const chunks = []; let size = 0;
    for await (const ch of req) { size += ch.length; if (size > max) fail(413, `That photo is over ${max / 1e6} MB.`); chunks.push(ch); }
    try {
      const r = await startScan(Buffer.concat(chunks), { owner: u.id, demo: !!dm, maxPixels: dm ? DEMO_SCAN.pixels : undefined });
      if (dm) { demoScans.record(dm.slice(5)); demoScanIp.record(ip); }
      return sendJson(res, 200, r);
    }
    catch (e) { if (!e.status) console.error('scan', e); fail(e.status || 500, e.status ? e.message : 'The scanner couldn’t read that photo. Try another.'); }
  }
  if (p === '/api/scan/cut' && m === 'POST') {
    const u = needEditor(c, req);
    const dm = demoMediaOf(db, u.company_id), ip = clientIp(req);
    const b = await readJson(req);
    if (!Array.isArray(b.box) || b.box.length !== 4) fail(400, 'Draw a box around the bottle.');
    if (dm && (!demoCuts.check(dm.slice(5)) || !demoCutIp.check(ip))) fail(429, 'That’s all the cuts for this demo. Refresh the page for a fresh demo.');
    try {
      const jpg = await cutScan(String(b.token || ''), b.box, u.id);
      if (dm) { demoCuts.record(dm.slice(5)); demoCutIp.record(ip); }
      return sendJson(res, 200, { preview: 'data:image/jpeg;base64,' + jpg.toString('base64') });
    }
    catch (e) { if (!e.status) console.error('cut', e); fail(e.status || 500, e.status ? e.message : 'The scanner couldn’t cut that out. Try a new box.'); }
  }
  // Spin scan: after the first frame is cut, each later frame is posted here, then all of them are kept together.
  if (p === '/api/scan/spin' && m === 'POST') {
    const u = needEditor(c, req);
    const dm = demoMediaOf(db, u.company_id);
    const token = url.searchParams.get('token') || '';
    const chunks = []; let size = 0;
    for await (const ch of req) { size += ch.length; if (size > 8e6) fail(413, 'That frame is too big.'); chunks.push(ch); }
    try { return sendJson(res, 200, { frames: await spinFrame(token, Buffer.concat(chunks), u.id, { maxPixels: dm ? DEMO_SCAN.pixels : undefined }) }); }
    catch (e) { if (!e.status) console.error('spin', e); fail(e.status || 500, e.status ? e.message : 'That frame didn’t work. Try the spin again.'); }
  }
  if (p === '/api/scan/spin/keep' && m === 'POST') {
    const u = needEditor(c, req);
    const dm = demoMediaOf(db, u.company_id);
    const b = await readJson(req);
    const frames = await spinFrames(String(b.token || ''), u.id);
    if (!frames) fail(410, 'That spin has expired. Record it again.');
    if (!dm) needRoom(c.company, frames.reduce((n, f) => n + f.length, 0));
    if (dm && demoSaves(c.company) >= DEMO_SCAN.saves) fail(429, demoFull);
    const name = str(b.name, 80) || 'Bottle';
    const stem = `${Date.now().toString(36)}-spin-${slugify(name).slice(0, 40) || 'bottle'}`;
    const urls = frames.map((jpg, i) => '/media/' + saveScan(dm, `${stem}-${String(i).padStart(2, '0')}.jpg`, jpg));
    db.prepare('INSERT INTO media(kind,title,file,mime,size,created_by,created_at,company_id,store_id) VALUES (?,?,?,?,?,?,?,?,?)')
      .run('file', `Bottle spin · ${name}`, urls[0].slice(7), 'image/jpeg', frames[0].length, u.id, now(), c.company, c.store);
    audit(db, u.id, 'spin scan bottle', name, c.company);
    return sendJson(res, 200, { frames: urls });
  }
  /* Photo by Photo (Nov 18): one photo at a time (`?i=0…11`, the box as fractions), each cut out on its own; then the 12
   * are lined up (align), looked at (frame), and kept as one spin. Retaking a photo is the same call with its number. */
  if (p === '/api/scan/photos' && m === 'POST') {
    const u = needEditor(c, req);
    const dm = demoMediaOf(db, u.company_id), ip = clientIp(req);
    const mime = String(req.headers['content-type'] || '').split(';')[0].trim();
    if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(mime)) fail(415, 'Take a photo, or upload a JPG, PNG or WebP.');
    const box = String(url.searchParams.get('box') || '').split(',').map(Number);
    if (box.length !== 4 || box.some((v) => !Number.isFinite(v))) fail(400, 'Line the bottle up in the guide.');
    if (!spinPhotoUser.check(u.id)) fail(429, 'That’s a lot of spin photos for one hour. Try again later.');
    if (dm) {
      const key = dm.slice(5);
      if (!demoSpinPhotos.check(key) || !demoCuts.check(key)) fail(429, 'That’s all the spin photos for this demo. Refresh the page for a fresh demo.');
      if (!demoCutIp.check(ip)) fail(429, 'Too many photos from here. Try again in an hour.');
    }
    const max = dm ? DEMO_SCAN.bytes : 25e6;
    if (Number(req.headers['content-length'] || 0) > max) fail(413, `That photo is over ${max / 1e6} MB.`);
    const chunks = []; let size = 0;
    for await (const ch of req) { size += ch.length; if (size > max) fail(413, `That photo is over ${max / 1e6} MB.`); chunks.push(ch); }
    try {
      const r = await spinPhoto(url.searchParams.get('token') || '', url.searchParams.get('i'), Buffer.concat(chunks), box,
        { owner: u.id, demo: !!dm, maxPixels: dm ? DEMO_SCAN.pixels : undefined, diff: process.env.SCANNER_STUB === '1' });
      spinPhotoUser.record(u.id);
      if (dm) { const key = dm.slice(5); demoSpinPhotos.record(key); demoCuts.record(key); demoCutIp.record(ip); }
      return sendJson(res, 200, { token: r.token, i: r.i, taken: r.taken, thumb: 'data:image/jpeg;base64,' + r.thumb.toString('base64') });
    }
    catch (e) { if (!e.status) console.error('spin photo', e); fail(e.status || 500, e.status ? e.message : 'That photo didn’t cut out. Take it again.'); }
  }
  if (p === '/api/scan/photos/align' && m === 'POST') {
    const u = needEditor(c, req);
    const b = await readJson(req);
    const token = String(b.token || '');
    const frames = await spinAlign(token, u.id).catch((e) => fail(e.status || 500, e.status ? e.message : 'The photos didn’t line up. Try again.'));
    if (!frames) fail(400, `Take all ${SPIN_PHOTOS} photos first.`);
    const v = crypto.randomBytes(3).toString('hex'); // a new lining-up, a new address (no stale frame from the cache)
    return sendJson(res, 200, { frames: frames.map((_, i) => `/api/scan/photos/frame?token=${encodeURIComponent(token)}&i=${i}&v=${v}`), odd: spinOdd(token, u.id) });
  }
  if (p === '/api/scan/photos/frame' && m === 'GET') {
    const u = needEditor(c, req);
    const jpg = spinAligned(url.searchParams.get('token') || '', Number(url.searchParams.get('i')), u.id);
    if (!jpg) fail(404, 'That photo has expired.');
    res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': jpg.length, 'Cache-Control': 'private, max-age=1800' });
    return res.end(jpg);
  }
  if (p === '/api/scan/photos/drop' && m === 'POST') {
    const u = needEditor(c, req);
    const b = await readJson(req);
    dropSpinSet(String(b.token || ''), u.id);
    return sendJson(res, 200, { ok: true });
  }
  if (p === '/api/scan/photos/keep' && m === 'POST') {
    const u = needEditor(c, req);
    const dm = demoMediaOf(db, u.company_id);
    const b = await readJson(req);
    const token = String(b.token || '');
    const frames = await spinAlign(token, u.id).catch((e) => fail(e.status || 500, e.status ? e.message : 'The photos didn’t line up. Try again.'));
    if (!frames) fail(400, `Take all ${SPIN_PHOTOS} photos first.`);
    if (!dm) needRoom(c.company, frames.reduce((n, f) => n + f.length, 0));
    if (dm && demoSaves(c.company) >= DEMO_SCAN.saves) fail(429, demoFull);
    const name = str(b.name, 80) || 'Bottle';
    const stem = `${Date.now().toString(36)}-spin-${slugify(name).slice(0, 40) || 'bottle'}`;
    const urls = frames.map((jpg, i) => '/media/' + saveScan(dm, `${stem}-${String(i).padStart(2, '0')}.jpg`, jpg));
    db.prepare('INSERT INTO media(kind,title,file,mime,size,created_by,created_at,company_id,store_id) VALUES (?,?,?,?,?,?,?,?,?)')
      .run('file', `Bottle spin · ${name}`, urls[0].slice(7), 'image/jpeg', frames[0].length, u.id, now(), c.company, c.store);
    audit(db, u.id, 'photo spin bottle', name, c.company);
    dropSpinSet(token, u.id);
    return sendJson(res, 200, { frames: urls });
  }
  /* Nov 25 · Add a Bottle (Figma Idea Board 47, approved Nov 25): Scan on My Phone from a desktop = a QR code (Tommy's
   * pick; no texting). The desktop makes a short-lived handoff; the phone (signed in to the same store as a manager) opens
   * /admin/bottle-scanner/phone/<token>, scans with the same scanner, and sends the kept photo back; the desktop polls for it.
   * Kept in memory only (20 minutes): nothing to migrate, and a deploy just means scanning again. */
  if (p === '/api/scan/handoff' && m === 'POST') {
    const u = needEditor(c, req);
    const b = await readJson(req, 4000);
    const kind = b.kind === 'spirit' ? 'spirit' : 'wine';
    for (const [k, v] of handoffs) if (v.until < Date.now()) handoffs.delete(k);
    if ([...handoffs.values()].filter((v) => v.owner === u.id).length >= 5) fail(429, 'That’s a lot of phone scans at once. Finish one, or wait a few minutes.');
    if (handoffs.size >= 500) fail(503, 'Too many phone scans right now. Try again in a few minutes.');
    const token = crypto.randomBytes(18).toString('base64url');
    handoffs.set(token, { owner: u.id, company: c.company, store: c.store, kind, name: str(b.name, 80) || '', until: Date.now() + HANDOFF_MS, photo: null, spin: null, opened: false });
    const link = `${isSecure(req) ? 'https' : 'http'}://${String(req.headers.host || 'www.miseacademy.app').replace(/[^\w.:-]/g, '')}/admin/bottle-scanner/phone/${token}`;
    const qr = (await import('qrcode')).default;
    const svg = await qr.toString(link, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
    return sendJson(res, 200, { token, link, qr: svg, until: new Date(Date.now() + HANDOFF_MS).toISOString() });
  }
  const hm = /^\/api\/scan\/handoff\/([\w-]{20,40})(?:\/(photo|open))?$/.exec(p);
  if (hm) {
    const u = needEditor(c, req);
    const h = handoffs.get(hm[1]);
    if (!h || h.until < Date.now() || h.company !== c.company || h.store !== c.store) fail(404, 'That phone scan has expired. Make a new code on your computer.');
    if (!hm[2] && m === 'GET') return sendJson(res, 200, { kind: h.kind, name: h.name, opened: h.opened, photo: h.photo, spin: h.spin, mine: h.owner === u.id });
    if (hm[2] === 'open' && m === 'POST') { h.opened = true; return sendJson(res, 200, { kind: h.kind, name: h.name }); }
    if (hm[2] === 'photo' && m === 'POST') {
      const b = await readJson(req, 8000);
      // only this store's own scans: the media rows the scanner just saved
      const ok = (url) => typeof url === 'string' && /^\/media\/[\w./-]+\.jpg$/.test(url) && !!db.prepare('SELECT 1 FROM media WHERE file = ? AND store_id = ?').get(url.slice(7), c.store);
      if (Array.isArray(b.spin)) { if (!b.spin.length || b.spin.length > 40 || !ok(b.spin[0])) fail(400, 'That spin wasn’t saved. Take it again.'); h.spin = b.spin.map(String); h.photo = null; }
      else { if (!ok(b.photo)) fail(400, 'That photo wasn’t saved. Take it again.'); h.photo = String(b.photo); h.spin = null; }
      audit(db, u.id, 'phone scan sent', h.name || h.kind, c.company);
      return sendJson(res, 200, { ok: true });
    }
    fail(405, 'Not allowed.');
  }
  if (p === '/api/scan/keep' && m === 'POST') {
    const u = needEditor(c, req);
    const dm = demoMediaOf(db, u.company_id);
    const b = await readJson(req);
    const jpg = lastCut(String(b.token || ''), u.id);
    if (!jpg) fail(410, 'That photo has expired. Take it again.');
    if (!dm) needRoom(c.company, jpg.length);
    if (dm && demoSaves(c.company) >= DEMO_SCAN.saves) fail(429, demoFull);
    const name = str(b.name, 80) || 'Bottle';
    const stem = `${Date.now().toString(36)}-bottle-${slugify(name).slice(0, 40) || 'scan'}`;
    const file = saveScan(dm, `${stem}.jpg`, jpg);
    // Nov 22: the transparent cut-out beside it (same folder, same name, .png), for later looks and print. Not a media row.
    const master = lastCutPng(String(b.token || ''), u.id);
    if (master) try { fs.writeFileSync(path.join(MEDIA_DIR, file.replace(/\.jpg$/, '.png')), master); } catch (e) { console.error('scan master', e.message); }
    const r = db.prepare('INSERT INTO media(kind,title,file,mime,size,created_by,created_at,company_id,store_id) VALUES (?,?,?,?,?,?,?,?,?)').run('file', `Bottle · ${name}`, file, 'image/jpeg', jpg.length, u.id, now(), c.company, c.store);
    audit(db, u.id, 'scan bottle', name, c.company);
    return sendJson(res, 200, mediaOut(db.prepare('SELECT * FROM media WHERE id = ?').get(r.lastInsertRowid)));
  }

  /* media */
  if (p === '/api/media' && m === 'GET') {
    needUser(c, req);
    const archived = url.searchParams.get('archived') ? 'IS NOT NULL' : 'IS NULL';
    return sendJson(res, 200, { media: db.prepare(`SELECT * FROM media WHERE store_id = ? AND archived_at ${archived} ORDER BY id DESC`).all(c.store).map(mediaOut),
      storage: { used: usedBy(c.company), cap: storageCapBytes() } });
  }
  if (p === '/api/media/youtube' && m === 'POST') {
    const u = needUser(c, req);
    const b = await readJson(req);
    const id = youtubeId(b.url);
    if (!id) fail(400, 'That doesn’t look like a YouTube link. Copy the link from the Share button.');
    const r = db.prepare('INSERT INTO media(kind,title,youtube_id,created_by,created_at,company_id,store_id) VALUES (?,?,?,?,?,?,?)').run('youtube', str(b.title, 200) || 'YouTube video', id, u.id, now(), c.company, c.store);
    audit(db, u.id, 'add youtube', id, c.company);
    return sendJson(res, 200, mediaOut(db.prepare('SELECT * FROM media WHERE id = ?').get(r.lastInsertRowid)));
  }
  if (p === '/api/media/upload' && m === 'POST') {
    const u = needUser(c, req);
    const mime = String(req.headers['content-type'] || '').split(';')[0].trim();
    if (!/^(image\/(jpeg|png|webp|gif)|video\/(mp4|quicktime|webm|x-m4v))$/.test(mime)) fail(415, 'Upload a photo (JPG, PNG, WebP) or a video (MP4, MOV, WebM).');
    const declared = Number(req.headers['content-length'] || 0);
    if (declared > MAX_UPLOAD) fail(413, 'That file is over 600 MB. Trim it, or post it to YouTube and paste the link.');
    const used = needRoom(c.company, declared);
    const budget = Math.min(MAX_UPLOAD, roomLeft(used));
    const original = decodeURIComponent(String(req.headers['x-filename'] || 'upload')).slice(0, 120);
    const ext = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'video/mp4': '.mp4', 'video/quicktime': '.mov', 'video/webm': '.webm', 'video/x-m4v': '.m4v' }[mime];
    const file = `${Date.now().toString(36)}-${slugify(original.replace(/\.[a-z0-9]+$/i, '')).slice(0, 40)}${ext}`;
    const dest = path.join(MEDIA_DIR, file);
    await new Promise((resolve, reject) => {
      let size = 0;
      const out = fs.createWriteStream(dest);
      req.on('data', (chunk) => {
        size += chunk.length;
        if (size > budget) { req.destroy(); out.destroy(); fs.rmSync(dest, { force: true }); reject(new HttpError(413, size > MAX_UPLOAD ? 'That file is over 600 MB.' : fullMessage(used))); }
      });
      req.pipe(out);
      out.on('finish', resolve);
      out.on('error', reject);
      req.on('error', reject);
    });
    const size = fs.statSync(dest).size;
    const r = db.prepare('INSERT INTO media(kind,title,file,mime,size,created_by,created_at,company_id,store_id) VALUES (?,?,?,?,?,?,?,?,?)').run('file', original, file, mime, size, u.id, now(), c.company, c.store);
    audit(db, u.id, 'upload', file, c.company);
    return sendJson(res, 200, mediaOut(db.prepare('SELECT * FROM media WHERE id = ?').get(r.lastInsertRowid)));
  }
  // Captions on an uploaded video (Nov 14, server/captions.mjs): the player looks them up by the video's address;
  // managers add (.vtt or .srt, sent as the request body), replace or remove them on their own store's videos.
  if (p === '/api/media/captions' && m === 'GET') {
    needReader(c, req);
    return sendJson(res, 200, { captions: captions.captionsFor(db, c.company, url.searchParams.get('video')) });
  }
  if (parts[1] === 'media' && /^\d+$/.test(parts[2] || '') && parts[3] === 'captions' && (m === 'PUT' || m === 'DELETE')) {
    const u = needUser(c, req);
    if (u.demo) fail(403, 'Uploads are off in the demo.');
    const x = { company: c.company, store: c.store };
    try {
      if (m === 'DELETE') { captions.removeCaptions(db, x, u, parts[2]); }
      else {
        if (Number(req.headers['content-length'] || 0) > captions.MAX_CAPTIONS) fail(413, 'That captions file is over 1 MB. Check it’s the right file.');
        const chunks = []; let size = 0;
        for await (const ch of req) { size += ch.length; if (size > captions.MAX_CAPTIONS) fail(413, 'That captions file is over 1 MB. Check it’s the right file.'); chunks.push(ch); }
        const name = decodeURIComponent(String(req.headers['x-filename'] || '')).slice(0, 120);
        captions.saveCaptions(db, x, u, parts[2], Buffer.concat(chunks).toString('utf8'), name);
      }
    } catch (e) { if (e instanceof captions.CaptionsError) fail(e.status, e.message); throw e; }
    return sendJson(res, 200, mediaOut(db.prepare('SELECT * FROM media WHERE id = ?').get(Number(parts[2]))));
  }
  if (parts[1] === 'media' && parts[2] && m === 'DELETE') {
    const u = needUser(c, req);
    const row = db.prepare('SELECT * FROM media WHERE id = ? AND store_id = ?').get(Number(parts[2]), c.store);
    if (!row) fail(404, 'We couldn’t find that file.');
    // Archived, not deleted: the file stays, so a page that used it still works and it can be restored.
    db.prepare('UPDATE media SET archived_at = ?, archived_by = ? WHERE id = ?').run(now(), u.id, row.id);
    audit(db, u.id, 'archive media', row.title || row.file || row.youtube_id, c.company);
    return sendJson(res, 200, { ok: true, archived: true });
  }
  if (parts[1] === 'media' && parts[2] && parts[3] === 'restore' && m === 'POST') {
    const u = needUser(c, req);
    const row = db.prepare('SELECT * FROM media WHERE id = ? AND store_id = ?').get(Number(parts[2]), c.store);
    if (!row) fail(404, 'We couldn’t find that file.');
    db.prepare('UPDATE media SET archived_at = NULL, archived_by = NULL WHERE id = ?').run(row.id);
    audit(db, u.id, 'restore media', row.title || row.file || row.youtube_id, c.company);
    return sendJson(res, 200, mediaOut(db.prepare('SELECT * FROM media WHERE id = ?').get(row.id)));
  }

  // Nov 14 (security review): rows saved without a company used to count as The Baldwin's (IFNULL(company_id, 1)), so
  // another company's or a demo's uploads, scans and edits showed in The Baldwin's Activity. Every row now carries its
  // company; older rows without one count for the company of the person who did it.
  if (p === '/api/audit' && m === 'GET') {
    needOwner(c, req);
    return sendJson(res, 200, { audit: db.prepare("SELECT a.*, u.name FROM audit a LEFT JOIN users u ON u.id = a.user_id WHERE IFNULL(a.company_id, u.company_id) = ? AND a.action NOT LIKE 'super:%' ORDER BY a.id DESC LIMIT 200").all(c.company) });
  }

  fail(404, 'Not found.');
}

/* ------------------------------ files ------------------------------ */
function sendFile(req, res, file, cache) {
  const stat = fs.statSync(file);
  const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const range = req.headers.range && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
  if (range) {
    let start = range[1] ? Number(range[1]) : stat.size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : stat.size - 1;
    if (!range[1]) end = stat.size - 1;
    if (start >= stat.size || start > end) { res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` }); return res.end(); }
    end = Math.min(end, stat.size - 1);
    res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${stat.size}`, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, 'Cache-Control': cache, ...SECURITY });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': stat.size, 'Accept-Ranges': 'bytes', 'Cache-Control': cache, ...SECURITY });
  fs.createReadStream(file).pipe(res);
}

function staticFile(req, res, url) {
  // A malformed address (a stray "%") is the visitor's mistake: answer 400, not a server error and a false alarm (Nov 15).
  let p;
  try { p = decodeURIComponent(url.pathname); } catch { res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY }); return res.end('Bad address'); }
  // A demo's scanned photos (Nov 12): only that demo's own people see them.
  const dm = /^\/media\/demo\/([a-z0-9-]+)\/([^/]+)$/.exec(p);
  if (dm) {
    const user = sessionUser(db, cookies(req)[SESSION_COOKIE]);
    const f = path.join(MEDIA_DIR, 'demo', dm[1], path.basename(dm[2]));
    if (!demoMediaAllowed(db, user, dm[1]) || !fs.existsSync(f)) { res.writeHead(404); return res.end('Not found'); }
    return sendFile(req, res, f, 'private, max-age=86400');
  }
  // Nov 14 (security review): uploads and chat photos were public to anyone with the link (upload names are a time and
  // the file's name). Now only signed-in people get them, and browsers keep them private (no shared caches).
  if (p.startsWith('/media/')) {
    const f = path.join(MEDIA_DIR, path.basename(p));
    const u = sessionUser(db, cookies(req)[SESSION_COOKIE]);
    // Nov 19: only the company that uploaded it, unless it's in the shared library (server/files.mjs, mediaVisible)
    if (!u || !fs.existsSync(f) || !mediaVisible(db, u, companyOf(u), path.basename(p), SHARED)) { res.writeHead(404); return res.end('Not found'); }
    return sendFile(req, res, f, 'private, max-age=31536000, immutable');
  }
  // Nov 22 (Your Look): a company's look files. Its own people and super admins; signed out, only what a worn look shows
  // before sign-in (its logo, icon, photo and link card). server/yourlook.mjs lookFileFor.
  if (p.startsWith('/look-files/')) {
    const u = sessionUser(db, cookies(req)[SESSION_COOKIE]);
    const hit = lookFileFor(db, u ? { ...u, company_id: companyOf(u) } : null, p);
    if (!hit) { res.writeHead(404); return res.end('Not found'); }
    return sendFile(req, res, hit.file, hit.cache);
  }
  // The book's page files are served through the API, to signed-in people only.
  if (p.startsWith('/content/')) { res.writeHead(404); return res.end('Not found'); }
  let f = path.join(DIST, path.normalize(p).replace(/^(\.\.[/\\])+/, ''));
  if (!f.startsWith(DIST)) { res.writeHead(403); return res.end(); }
  // Nov 19: the old share card (The Baldwin's, until the per-account cards) went; old previews that point at it get Mise's
  if (p === '/share.jpg') { res.writeHead(301, { Location: '/img/mise-brand/share-card.jpg', 'Cache-Control': 'public, max-age=86400', ...SECURITY }); return res.end(); }
  if (p === '/index.html') return sendPage(req, res, '/');
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) {
    // Nov 16: an account's own photos and logo (server/account.mjs) keep their /img/ and /icons/ addresses
    const own = publicFile(p);
    if (own) return sendFile(req, res, own, /^\/img\//.test(p) ? 'public, max-age=31536000, immutable' : 'no-cache'); // the same caching as the build's
    if (/^\/(content|img|assets|icons)\//.test(p)) { res.writeHead(404); return res.end('Not found'); }
    return sendPage(req, res, p);
  }
  const cache = /^\/(assets|img)\//.test(p) ? 'public, max-age=31536000, immutable' : 'no-cache';
  sendFile(req, res, f, cache);
}

/** The app's page (dist/index.html) with the link-preview tags for this address (Nov 19, server/links.mjs).
 *  /<account>: that account's card and its sign-in. One-segment addresses that are neither an account nor the app's get
 *  the app's usual not-found page with a 404, so a mistyped link says so. Everything else: the Mise card. */
function sendPage(req, res, p) {
  const seg = /^\/([^/]+)\/?$/.exec(p)?.[1] ?? null;
  const slug = seg?.toLowerCase() ?? null;
  const go = (to, code = 302) => { res.writeHead(code, { Location: to, 'Cache-Control': 'no-cache', ...SECURITY }); res.end(); };
  // Nov 23: /<account>/join (its Join with a Code) and /<account>/sign-in (= /<account>), in its look, with its card
  const sub = /^\/([^/]+)\/(join|sign-in|set-up-sign-in)\/?$/i.exec(p); // Nov 25: + Set Up Your Sign-In
  if (sub && !isReserved(sub[1].toLowerCase())) {
    const [s1, s2] = [sub[1].toLowerCase(), sub[2].toLowerCase()];
    const sco = SLUG.test(s1) ? accountByLink(db, s1) : null;
    if (sco && p !== `/${sco.slug}/${s2}`) return go(`/${sco.slug}/${s2}`, 301); // /The-Baldwin/Join/ → /the-baldwin/join
    const html = Buffer.from(sco ? accountHtml(sco, s2) : miseHtml());
    res.writeHead(sco ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': html.length, 'Cache-Control': 'no-cache', ...SECURITY });
    return res.end(req.method === 'HEAD' ? undefined : html);
  }
  if (slug && Object.hasOwn(DEMO_LINKS, slug)) return go(DEMO_LINKS[slug]);
  const co = slug && SLUG.test(slug) ? accountByLink(db, slug) : null;
  if (co && p !== '/' + co.slug) return go('/' + co.slug, 301); // /The-Baldwin/ → /the-baldwin
  const status = !co && slug && !isReserved(slug) ? 404 : 200;
  const body = Buffer.from(co ? accountHtml(co) : miseHtml(p));
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': body.length, 'Cache-Control': 'no-cache', ...SECURITY });
  res.end(req.method === 'HEAD' ? undefined : body);
}

http.createServer(async (req, res) => {
  // Nov 23 (Tommy typed miseacademy.app//the-baldwin and got the Mise page): repeated slashes go to the one clean address,
  // query kept. GET and HEAD only, so a POST is never turned into a GET. ("//x" would otherwise read as a host name.)
  const raw = req.url || '/', qAt = raw.indexOf('?'), rawPath = qAt < 0 ? raw : raw.slice(0, qAt);
  if (/\/{2,}/.test(rawPath) && (req.method === 'GET' || req.method === 'HEAD')) {
    res.writeHead(301, { Location: rawPath.replace(/\/{2,}/g, '/') + (qAt < 0 ? '' : raw.slice(qAt)), 'Cache-Control': 'no-cache', ...SECURITY });
    return res.end();
  }
  const url = new URL(req.url || '/', 'http://x');
  res.acceptEncoding = req.headers['accept-encoding']; // sendJson compresses for it
  try {
    if (url.pathname.startsWith('/api/')) await api(req, res, url);
    else if (req.method === 'GET' || req.method === 'HEAD') staticFile(req, res, url);
    else { res.writeHead(405); res.end(); }
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    if (status === 500) { console.error(e); logError(db, 'server', `${req.method} ${url.pathname}`, e); }
    if (!res.headersSent) sendJson(res, status, { error: status === 500 ? 'Something went wrong on our side. Try again.' : e.message });
    else res.end();
  }
}).listen(PORT, function () {
  // KEEP_ALIVE_MS: the tests set 0, so the server never drops an idle connection itself. A test busy for a few seconds
  // can't time its own idle connections out, and would send its next request on one the server had just closed (ECONNRESET).
  if (process.env.KEEP_ALIVE_MS) this.keepAliveTimeout = Number(process.env.KEEP_ALIVE_MS);
  console.log(`Mise on http://localhost:${this.address().port}`); // the tests read the port from this line
  if (process.env.RAILWAY_VOLUME_MOUNT_PATH || process.env.SCANNER_WARM === '1') warmOnStart(); });
