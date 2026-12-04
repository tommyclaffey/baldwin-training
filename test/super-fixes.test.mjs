// Dec 4 (Tommy's screenshot of Super admin → Companies saying "Not found."): a tab whose sign-in changed underneath it
// (Sign In As, Work Here or a sign-in in another tab, or the session ending) kept showing the super admin, and the server
// answered its requests "Not found." Now the tab checks who it is, follows the new sign-in and says so. Also: every admin
// page title in the Mise look is the one serif (Instrument Serif Italic), at the page-title sizes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { totpAt } from '../server/auth.mjs';
import { giveAccount, startServer, startChrome } from './helpers.mjs';

const root = new URL('..', import.meta.url).pathname;
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('the session check: refusals from the super admin ask who this tab is; the session listens, on focus too', () => {
  const api = read('src/lib/api.ts'), session = read('src/lib/session.tsx'), sup = read('src/admin/super.tsx');
  assert.match(api, /res\.status === 401 \|\| \(\(res\.status === 403 \|\| res\.status === 404\) && path\.startsWith\('\/api\/super\/'\)\)\) sessionCheck\(\)/);
  assert.match(session, /addEventListener\(SESSION_CHECK, check\)/);
  assert.match(session, /addEventListener\('focus', check\)/);
  assert.match(session, /visibilitychange/);
  assert.match(sup, /return <Navigate to="\/admin" replace \/>/, 'a tab that isn’t the super admin any more goes to its own admin');
});

test('Mise: every admin page title is Instrument Serif Italic, 72 (50 on phones); other looks keep theirs', () => {
  const css = read('src/styles.css');
  assert.match(css, /\.brand-mise :is\(\.admin-page h1, \.editor h1\) \{ font-family: 'Instrument Serif', Georgia, serif !important; font-style: italic !important;[^}]*font-size: 72px;/);
  assert.match(css, /@media screen and \(max-width: 859px\) \{ \.brand-mise :is\(\.admin-page h1, \.editor h1\) \{ font-size: 50px; \} \}/);
  assert.match(css, /\.brand-mise \.tip-title \{ font-size: 72px;/);
  assert.match(css, /^\.admin-page h1, \.editor h1 \{ margin: 0; font-size: 32px;/m, 'the shared (every look) admin title is unchanged');
});

test('HQ sidebar counts follow the mode in Mise; Companies and Log stack on phones; Prep\'s title is 50 on phones', () => {
  const css = read('src/styles.css'), sup = read('src/admin/super.tsx');
  assert.match(css, /\.brand-mise \.hq-count:not\(\.alert\) \{ background: rgb\(var\(--eg-ink-rgb\) \/ \.12\); color: var\(--eg-ink\); \}/);
  assert.match(css, /\.brand-mise \.hq-count\.alert \{ background: var\(--eg-fig\); color: #FFFFFF; \}/);
  assert.match(css, /\.stack:has\(> \.companies-table\) \{ container-type: inline-size; \}\n@container \(max-width: 899px\)/);
  assert.match(sup, /<table className="table stack-table companies-table">/);
  assert.match(sup, /<table className="table stack-table log-table">/);
  for (const l of ['Plan and Look', 'Owners and managers', 'Staff', 'Join code', 'Last active', 'Who', 'What', 'Company']) assert.ok(sup.includes(`data-label="${l}"`), l);
  assert.match(css, /@media screen and \(max-width: 859px\) \{ \.brand-mise \.prp-title \{ font-size: 50px !important; line-height: 1 !important; \} \}/);
});

test('Mise dark: logos for dark backgrounds in HQ and the demo picker; the phone drawer is espresso; every sidebar count one look', () => {
  const css = read('src/styles.css'), hq = read('src/admin/hq.tsx'), shell = read('src/admin/AdminApp.tsx'), pick = read('src/components/DemoPicker.tsx'), theme = read('src/lib/theme.ts');
  assert.match(theme, /export const miseThemeNow = \(\): Theme => \(miseDark \? MISE_DARK : THEMES\.mise\);/);
  assert.match(shell, /<LookLogo t=\{miseThemeNow\(\)\} alt="Mise Academy, HQ home" \/>/);
  assert.match(hq, /<LookLogo t=\{dark \? ON_DARK : ON_LIGHT\} height=\{28\} alt="" \/>/);
  assert.match(pick, /<LookLogo t=\{dark \? MISE_DARK : THEMES\.mise\} height=\{64\} big \/>/);
  assert.match(css, /\.brand-mise\.mise-dark \.side \{ --glass-fill: rgb\(30 26 24 \/ \.9\); \}/);
  assert.match(css, /\.brand-mise \.hq-menu-btn \{ background: var\(--eg-glass-strong\);/);
  assert.match(css, /\.brand-mise \.side \[data-name="Count"\] \{[^}]*height: 22px !important;[^}]*background: rgb\(var\(--eg-ink-rgb\) \/ \.12\) !important;/);
  assert.match(css, /\.brand-mise \.admin-side nav \.admin-count, \.brand-mise \.admin-count \{ box-sizing: border-box; height: 22px;/);
});

const CHROME = process.env.CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
const BROWSER = CHROME && fs.existsSync(path.join(root, 'dist/index.html')) ? {} : { skip: 'needs a build (npm run build) and Chrome' };

test('browser: Super admin open, the sign-in changes in another tab (Sign In As) → the tab follows it and says so, no "Not found."', BROWSER, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bt-stale-'));
  giveAccount(dir);
  const { server, base } = await startServer({ ...process.env, DATA_DIR: dir, OWNER_EMAIL: 'owner@stale.test', SUPERADMIN_EMAIL: 'tommy@stale.test', PREP_WEEKLY: 'off' });
  const { proc, port, profile } = await startChrome(CHROME, { profilePrefix: 'bt-stale-chrome-' });
  let ws;
  try {
    // the people: The Baldwin's owner, and the super admin with two-step sign-in, in HQ
    let jar = '';
    const call = async (p, { method = 'GET', body } = {}) => {
      const r = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', 'X-BT': '1', 'X-Forwarded-For': '10.41.2.9', ...(jar ? { Cookie: jar } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
      const s = r.headers.get('set-cookie'); if (s) jar = s.split(';')[0];
      return { status: r.status, data: await r.json().catch(() => null) };
    };
    assert.equal((await fetch(base + '/api/setup', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-BT': '1', 'X-Forwarded-For': '10.41.2.8' }, body: JSON.stringify({ name: 'Jeff Rowan', email: 'owner@stale.test', password: 'long-enough-1' }) })).status, 200);
    assert.equal((await call('/api/setup', { method: 'POST', body: { name: 'Tommy', email: 'tommy@stale.test', password: 'long-enough-1' } })).status, 200);
    const secret = (await call('/api/2fa/start', { method: 'POST' })).data.secret;
    assert.equal((await call('/api/2fa/enable', { method: 'POST', body: { code: totpAt(secret, Math.floor(Date.now() / 30000)) } })).status, 200);

    for (let i = 0; i < 100 && !ws; i++) { try { const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((x) => x.type === 'page'); if (t) ws = new WebSocket(t.webSocketDebuggerUrl); } catch { /* starting */ } await sleep(200); }
    if (ws.readyState !== 1) await new Promise((r) => ws.addEventListener('open', r));
    let id = 0; const pend = new Map();
    ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
    const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    const ev = async (x) => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.result?.value;
    const until = async (x, ms = 10000) => { for (let t = 0; t < ms; t += 100) { const v = await ev(x); if (v) return v; await sleep(100); } return ev(x); };
    await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    const cookie = (j) => { const [name, ...v] = j.split('='); return send('Network.setCookie', { name, value: v.join('='), url: base }); };
    await cookie(jar);
    await send('Page.navigate', { url: base + '/admin/super' });
    assert.ok(await until(`!!document.querySelector('.tabs-row') && /Mise Academy/.test(document.body.innerText)`), 'Super admin → Companies is open');

    // "another tab": Sign In As The Baldwin's owner, which changes this browser's sign-in
    const jeff = (await call('/api/super/users?q=Jeff')).data.users[0];
    assert.equal((await call(`/api/super/users/${jeff.id}/sign-in-as`, { method: 'POST' })).status, 200);
    await cookie(jar);

    // this tab: People, then Companies (Companies asks the server again)
    await ev(`[...document.querySelectorAll('.tabs-row a')].find(a=>a.textContent==='People').click()`); await sleep(800);
    await ev(`[...document.querySelectorAll('.tabs-row a')].find(a=>a.textContent==='Companies')?.click()`);
    const note = await until(`document.querySelector('.session-note')?.innerText || ''`);
    assert.match(note, /This tab is now signed in as Jeff Rowan \(Sign In As\)\. The sign-in changed in another tab\./);
    assert.ok(await until(`location.pathname === '/admin'`), 'off the super admin, onto their own admin');
    assert.equal(await ev(`/Not found/.test(document.body.innerText)`), false, 'no dead “Not found.” screen');

    // back to the super admin "in another tab", then this tab comes back into view: it follows again
    assert.equal((await call('/api/super/return', { method: 'POST' })).status, 200);
    await cookie(jar);
    await ev(`[...document.querySelectorAll('.session-note button')].find(b=>b.textContent==='Stay Here').click()`);
    await sleep(2200); // the check runs at most every 2 s
    await ev(`window.dispatchEvent(new Event('focus'))`);
    assert.match(await until(`document.querySelector('.session-note')?.innerText || ''`), /This tab is now signed in as Tommy\./);

    // back from Sign In As, the super admin works in that company: work in Mise HQ again (its sidebar has the counts)
    const hq = (await call('/api/super/overview')).data.companies.find((x) => x.hq);
    assert.equal((await call('/api/super/act', { method: 'POST', body: { companyId: hq.id } })).status, 200);
    await cookie(jar);
    // Super admin → Companies fits a phone, a tablet and a 1024 laptop: nothing past the card, the page never widens
    for (const [w, mobile] of [[402, true], [768, false], [1024, false], [1440, false]]) {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile });
      await send('Page.navigate', { url: base + '/admin/super' });
      assert.ok(await until(`!!document.querySelector('.companies-table tbody tr')`), 'Companies at ' + w);
      assert.equal(await ev(`document.documentElement.scrollWidth`), w, 'the page stays ' + w + ' wide');
      assert.ok(await ev(`(()=>{const t=document.querySelector('.companies-table');return t.scrollWidth<=t.clientWidth+1})()`), 'nothing past the card at ' + w);
    }
    // the HQ sidebar's counts: a visible circle in light and dark, the number centred
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    for (const mode of ['light', 'dark']) {
      await ev(`localStorage.setItem('mise-theme','${mode}')`);
      await send('Page.navigate', { url: base + '/admin/super' });
      assert.ok(await until(`!!document.querySelector('.hq-side-bar .hq-count')`), await ev(`location.pathname+' '+(document.querySelector('.hq-side-bar')?.innerText||'no sidebar').slice(0,200)`));
      const c = await ev(`(()=>{const e=document.querySelector('.hq-side-bar .hq-count:not(.alert)');const s=getComputedStyle(e);const r=e.getBoundingClientRect();const g=document.createRange();g.selectNodeContents(e);const t=g.getBoundingClientRect();return {bg:s.backgroundColor,fg:s.color,dx:Math.abs(t.left+t.width/2-(r.left+r.width/2)),dy:Math.abs(t.top+t.height/2-(r.top+r.height/2)),dark:document.documentElement.classList.contains('mise-dark')}})()`);
      assert.equal(c.dark, mode === 'dark');
      assert.equal(c.bg, mode === 'dark' ? 'rgba(245, 241, 236, 0.12)' : 'rgba(21, 18, 17, 0.12)', mode + ': the circle follows the mode');
      assert.ok(c.dx < 0.6 && c.dy < 0.6, mode + ': the number is centred both ways');
      // the HQ logo: the version for the mode's background (the existing exports, never changed)
      assert.match(await ev(`document.querySelector('.hq-side-bar .look-logo-art').getAttribute('src')`), mode === 'dark' ? /mise-dark\.svg$/ : /mise-light\.svg$/, mode + ': the HQ sidebar logo');
    }
    // the phone HQ bar in dark: the cream wordmark, and the menu button is a capsule you can see
    await send('Emulation.setDeviceMetricsOverride', { width: 402, height: 874, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: base + '/admin/super' });
    assert.ok(await until(`!!document.querySelector('.hq-phonebar .look-logo-art')`));
    assert.match(await ev(`document.querySelector('.hq-phonebar .look-logo-art').getAttribute('src')`), /mise-dark\.svg$/);
    assert.notEqual(await ev(`getComputedStyle(document.querySelector('.hq-menu-btn')).backgroundColor`), 'rgba(0, 0, 0, 0)');
  } finally {
    try { ws?.close(); } catch { /* gone */ }
    proc.kill(); server.kill();
    fs.rmSync(dir, { recursive: true, force: true }); try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* busy */ }
  }
});
