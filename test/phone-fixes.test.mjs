// Phone fixes (Dec 6, 2026). Tommy, on his iPhone in The Baldwin's look: "what is the edit button", "there is a strange box
// on the tip input fields", "when I switch from light to dark mode back to light you lose the icon".
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer, startChrome } from './helpers.mjs';
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const T = await import('../src/lib/theme.ts');

test('styles: the light / dark button changes on hover only where there is a pointer, and keeps its fill', () => {
  const css = read('src/styles.css');
  assert.doesNotMatch(css, /^[^@\n]*\.theme-toggle:hover/m, 'every hover rule sits in @media (hover: hover)');
  assert.doesNotMatch(css, /html:not\(\.brand-mise\) \.theme-toggle:hover \{ background/);
});

test('an owed item: the status pill sits clear of the title (Tommy, Dec 6: "this doesn\'t look good")', () => {
  const css = read('src/tips/tips.css');
  assert.match(css, /\.tip-title \+ \.tip-detailtop \{ margin: 18px 0 20px; \}/);
});

test('status bar colour: the page under glass, the dark panel above a flat bar; dark looks dark', () => {
  const b = T.lookTheme('baldwin');
  assert.equal(T.barColor(b), T.color(b, 'page'));
  T.setLookGlass(false);
  try { const f = T.lookTheme('baldwin'); assert.equal(T.barColor(f), T.color(f, 'inverse')); } finally { T.setLookGlass(true); }
  assert.equal(T.barColor(T.THEMES.mise).toUpperCase(), '#F4F1ED');
  const init = read('public/theme-init.js');
  assert.match(init, /'#121011' : '#F4F1ED'/); assert.match(init, /theme-color/);
});

const CHROME = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => p && fs.existsSync(p));
test('browser: toggle there and back keeps its icon and the status bar; one ring on a money field; Edit only where it works', { skip: CHROME ? false : 'Chrome not found', timeout: 240_000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bt-phone-'));
  const { server, base } = await startServer({ DATA_DIR: dir });
  const { proc, port, profile } = await startChrome(CHROME);
  let ws;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    assert.ok(port, 'Chrome did not start');
    for (let i = 0; i < 100 && !ws; i++) { const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json().catch(() => [])).find((x) => x.type === 'page'); if (t) ws = new WebSocket(t.webSocketDebuggerUrl); else await sleep(100); }
    if (ws.readyState !== 1) await new Promise((r) => ws.addEventListener('open', r));
    let id = 0; const pend = new Map();
    ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
    const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    const ev = async (x) => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.result?.value;
    const until = async (x, ms = 20000) => { for (let t = 0; t < ms; t += 100) { const v = await ev(x); if (v) return v; await sleep(100); } return ev(x); };
    await send('Page.enable'); await send('Runtime.enable'); await send('DOM.enable'); await send('CSS.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 402, height: 874, deviceScaleFactor: 1, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true }); await send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'hover', value: 'none' }] });
    await send('Page.navigate', { url: `${base}/demo` }); await sleep(800);
    assert.equal(await ev(`fetch('/api/demo/start',{method:'POST',headers:{'X-BT':'1','Content-Type':'application/json'},body:JSON.stringify({role:'manager',demo:'baldwin'})}).then(r=>r.status)`), 200);
    await ev(`sessionStorage.setItem('bt-demo-tab','1')`);
    await send('Page.navigate', { url: `${base}/food-matrix` });
    assert.ok(await until(`!!document.querySelector('.mobile-tools .em-toggle')`), 'Edit on the Food Matrix');
    assert.equal(await ev(`getComputedStyle(document.querySelector('.em-toggle')).borderRadius`), '999px');

    const look = `(()=>{const e=document.querySelector('.bar-theme'),c=getComputedStyle(e);return [c.backgroundColor,c.color,document.querySelector('meta[name=theme-color]').content].join('|')})()`;
    const before = await ev(look);
    await ev(`document.querySelector('.bar-theme').click()`); assert.ok(await until(`document.documentElement.classList.contains('look-dark')`));
    assert.notEqual((await ev(look)).split('|')[2], before.split('|')[2], 'the status bar goes dark');
    await ev(`document.querySelector('.bar-theme').click()`); assert.ok(await until(`!document.documentElement.classList.contains('look-dark')`));
    const root = (await send('DOM.getDocument')).result.root.nodeId;
    const { nodeId } = (await send('DOM.querySelector', { nodeId: root, selector: '.bar-theme' })).result;
    await send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover'] }); // what a phone leaves behind after a tap
    assert.equal(await ev(look), before, 'light again: same capsule, icon and status bar');

    // Tommy, Dec 6: "there is just way too much at the top": logo + menu; light / dark and Edit Mode are at the top of the menu
    const tools = `[...document.querySelectorAll('.mobile-tools > *')].filter(e=>e.offsetWidth).map(e=>e.className.split(' ')[0]).join()`;
    assert.equal(await ev(tools), 'menu-btn');
    assert.deepEqual(await ev(`(()=>{const s=document.querySelector('.side').getBoundingClientRect();return [...document.querySelectorAll('.side-quick button')].map(b=>[b.textContent,b.scrollWidth<=b.clientWidth&&b.getBoundingClientRect().right<=s.right-12])})()`), [['Dark Mode', true], ['Edit Mode', true]]);
    // Dec 9: the manager pages' phone bar is the logo alone too; Dark Mode is in the strip
    await send('Page.navigate', { url: `${base}/admin` }); assert.ok(await until(`!!document.querySelector('.admin-side nav')`));
    assert.equal(await ev(`[...document.querySelectorAll('.theme-toggle.admin-theme')].filter(e=>e.offsetWidth).length`), 0);
    assert.ok(await ev(`!!document.querySelector('.admin-strip-theme')?.offsetWidth && /Mode/.test(document.querySelector('.admin-strip-theme').textContent)`));
    await send('Page.navigate', { url: `${base}/` }); assert.ok(await until(`!!document.querySelector('.tabbar')`));
    // Dec 8: the page fades out behind the tab bar (not in Team Chat, where nothing runs behind it), and the fade never takes a tap
    const fade = `(()=>{const c=getComputedStyle(document.body,'::after');return [c.display!=='none'&&c.content!=='none'&&/gradient/.test(c.backgroundImage),c.pointerEvents].join()})()`;
    await ev(`document.body.classList.remove('menu-lock');document.querySelectorAll('[aria-modal]').forEach(e=>e.removeAttribute('aria-modal'))`); assert.equal(await ev(fade), 'true,none');
    // Dec 7: the message box in Team Chat can be tapped (the tab bar used to cover it)
    await send('Page.navigate', { url: `${base}/team-chat/foh` }); assert.ok(await until(`!!document.querySelector('.tc-compose textarea')`));
    assert.ok(await until(`(()=>{const c=document.querySelector('.tc-compose').getBoundingClientRect();return c.height>0&&c.bottom<=innerHeight-84&&document.documentElement.scrollHeight<=innerHeight+1})()`), 'the message box is above the tab bar, and the page does not scroll');
    await send('Page.navigate', { url: `${base}/food-matrix` }); assert.ok(await until(`!!document.querySelector('.em-toggle')`));
    await ev(`document.querySelector('.em-toggle').click()`); // Edit Mode on, then to Tips
    await send('Page.navigate', { url: `${base}/tips` });
    assert.ok(await until(`[...document.querySelectorAll('.tip button')].some(b=>/Log a Shift/.test(b.textContent))`));
    assert.equal(await ev(`document.querySelectorAll('.em-toggle, .em-card, .em-bar').length`), 0, 'nothing to edit on Tips');
    assert.equal(await ev(`document.body.classList.contains('edit-on')`), false);
    await ev(`[...document.querySelectorAll('.tip button')].find(b=>/Log a Shift/.test(b.textContent)).click()`);
    assert.ok(await until(`!!document.querySelector('.tip-sheet input[name=total]')`));
    await ev(`document.querySelector('.tip-sheet input[name=total]').focus()`);
    const ring = await ev(`(()=>{const i=document.activeElement,c=getComputedStyle(i),w=getComputedStyle(i.parentElement);return {name:i.name,fv:i.matches(':focus-visible'),inner:c.boxShadow,outline:c.outlineStyle,wrap:w.boxShadow}})()`);
    assert.deepEqual([ring.name, ring.fv, ring.inner, ring.outline], ['total', true, 'none', 'none'], 'no box inside the field');
    assert.match(ring.wrap, /0px 0px 0px 2px/, 'the field itself shows focus');
    await send('Page.navigate', { url: `${base}/food-matrix` });
    assert.ok(await until(`!!document.querySelector('.em-toggle.on')`), 'Edit Mode stayed on');
  } finally {
    try { ws?.close(); } catch { /* gone */ }
    proc.kill(); server.kill(); await sleep(500);
    for (const d of [dir, profile]) try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* busy */ }
  }
});
