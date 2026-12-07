// Dark mode, the parts text checks miss (Dec 6, 2026): ticked boxes, selected tabs, icons, the @ count, the cleaning timer.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer, startChrome } from './helpers.mjs';
const css = fs.readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');

test('the dark fixes only ever apply in dark mode', () => {
  for (const [from, to, dark] of [['/* ══ Dec 6 (Mise dark, the parts', '/* ══ Dec 4: liquid glass and light / dark', /^\.brand-mise\.mise-dark /], ["/* ══ Dec 6 (every other look's dark, the parts", null, /^\.look-dark /]]) {
    const a = css.indexOf(from); assert.ok(a > 0, from);
    const rules = css.slice(a, to ? css.indexOf(to) : undefined).replace(/\/\*[\s\S]*?\*\//g, '').split('}').map((r) => r.split('{')[0].trim()).filter(Boolean);
    assert.ok(rules.length > 15);
    for (const r of rules) assert.match(r, dark, r);
  }
});
const CHROME = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => p && fs.existsSync(p));

const RATIO = `(a,b)=>{const L=(s)=>{const m=s.match(/[\\d.]+/g).slice(0,3).map(Number).map(v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4});return .2126*m[0]+.7152*m[1]+.0722*m[2]};const x=L(a),y=L(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}`;
test('browser, dark: a ticked box and the selected tab stand out; the cleaning timer, the Settled check and the @ count read', { skip: CHROME ? false : 'Chrome not found', timeout: 240_000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bt-dark-'));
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
    for (const demo of ['baldwin', 'mise']) {
      await send('Page.navigate', { url: `${base}/demo${demo === 'mise' ? '/mise' : ''}` }); await sleep(800);
      assert.equal(await ev(`fetch('/api/demo/start',{method:'POST',headers:{'X-BT':'1','Content-Type':'application/json'},body:JSON.stringify({role:'employee',demo:'${demo}'})}).then(r=>r.status)`), 200);
      await ev(`sessionStorage.setItem('bt-demo-tab','1');localStorage.setItem('${demo === 'mise' ? 'mise-theme' : 'look-theme:baldwin'}','dark')`);
      await send('Page.navigate', { url: `${base}/food-matrix` });
      assert.ok(await until(`!!document.querySelector('[aria-checked="true"] [data-name="Checkbox"]') && /(look|mise)-dark/.test(document.documentElement.className)`), demo);
      const r = async (fg, bg) => ev(`(${RATIO})(${fg},${bg})`);
      const css2 = (sel, p) => `getComputedStyle(document.querySelector(${JSON.stringify(sel)})).getPropertyValue('${p}')`;
      const page = css2('body', 'background-color');
      assert.ok(await r(css2('[aria-checked="true"] [data-name="Checkbox"]', 'background-color'), page) > 7, demo + ': ticked box');
      assert.ok(await r(css2('[aria-checked="true"] [data-name="Checkbox"] svg path', 'stroke'), css2('[aria-checked="true"] [data-name="Checkbox"]', 'background-color')) > 7, demo + ': its check');
      assert.ok(await r(css2('[data-name="View toggle"] [aria-pressed="true"]', 'background-color'), css2('[data-name="View toggle"]', 'background-color')) > 7, demo + ': selected tab');
      assert.ok(await r(css2('.tab-count.at', 'color'), css2('.tab-count.at', 'background-color')) > 4.5, demo + ': the @ count');
      await send('Page.navigate', { url: `${base}/cleanliness` });
      assert.ok(await until(`document.querySelectorAll('[data-name="Timer"] .ftext').length > 1`));
      assert.ok(await r(css2('[data-name="Timer"] .ftext:last-child', 'color'), css2('[data-name="Timer"] [data-name="Ellipse"] + [data-name="Ellipse"]', 'background-color')) > 4.5, demo + ': the timer');
      await send('Page.navigate', { url: `${base}/tips/owed` }); // (Owed to You always lists a settled item; a week may have none, Dec 7)
      assert.ok(await until(`!!document.querySelector('.tip-pill.settled svg')`));
      assert.ok(await r(css2('.tip-pill.settled svg', 'color'), css2('.tip-pill.settled', 'background-color')) > 4.5, demo + ': Settled');
    }
  } finally {
    try { ws?.close(); } catch { /* gone */ }
    proc.kill(); server.kill(); await sleep(500);
    for (const d of [dir, profile]) try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* busy */ }
  }
});
