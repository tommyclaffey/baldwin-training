// The alignment gate (Dec 7, 2026; rule "📐 The alignment gate" in Tommy's CLAUDE.md). Tommy, Dec 6: "we need to make some rules
// and figure out how we prevent this from being so sloppy … how I can get you to center and align things properly."
// tools/align-check.mjs measures the core screens from pixels. Something out of line fails here, so it can't deploy.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from './helpers.mjs';
import { ALLOW, openDemo, unique } from '../tools/align-check.mjs';
const CHROME = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => p && fs.existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const words = (m) => unique(m.found).map((f) => `${f.kind}: ${f.text ? `“${f.text.slice(0, 40)}” ` : ''}${f.msg} (${f.at})`);

test('every exception says why', () => { for (const a of ALLOW) assert.ok(a.length === 3 && a[2].length > 20, a.join()); });

test('browser: core screens line up, in three looks, and the gate still sees the old mistakes', { skip: CHROME ? false : 'Chrome not found', timeout: 240_000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'align-')); const { server, base } = await startServer({ DATA_DIR: dir });
  const run = async (o, screens) => {
    const b = await openDemo({ base, chrome: CHROME, height: o.width > 700 ? 1600 : 2400, ...o });
    const css = (t) => b.ev(`(()=>{document.getElementById('brk')?.remove();const s=document.createElement('style');s.id='brk';s.textContent=${JSON.stringify(t)};document.head.append(s)})()`);
    // without the look's typefaces (Google Fonts out of reach) there is nothing true to measure
    if (!(await b.until(`[...document.fonts].some(f=>f.status==='loaded')`, 20_000))) { await b.close(); console.log('# the web fonts did not load: ' + o.look + ' not measured'); return; }
    try { for (const s of screens) { const [url, act] = Array.isArray(s) ? s : [s]; await b.go(url, 350); if (act) { await act(b, css); await sleep(700); } const at = [o.look, o.mode || 'light', o.width, url].join(' '); const m = await b.measure(); if (process.env.ALIGN_OUT && m.found.length) fs.writeFileSync(path.join(process.env.ALIGN_OUT, at.replace(/\W+/g, '-') + '.png'), m.png); assert.deepEqual(words(m), [], at); if (act?.breaks) for (const [t, want] of act.breaks) { await css(t); await sleep(300); assert.match(words(await b.measure()).join('\n'), want, 'the gate sees: ' + t); await css(''); } } } finally { await b.close(); }
  };
  const still = (breaks, f = async () => {}) => Object.assign(f, { breaks });
  const edit = still([['.ed-affix{white-space:normal!important}', /space: .*SautéStation/]], async (b) => { for (let i = 0; i < 4 && !(await b.until(`!!document.querySelector('.ed-affix')`, i ? 1500 : 100)); i++) await b.ev(`document.querySelector('.em-toggle').click()`); assert.ok(await b.until(`!!document.querySelector('.ed-affix')`)); });
  const owed = still([['.tip-title + .tip-detailtop{margin-top:0!important}', /touch: .*Part Settled/]], async (b) => { assert.ok(await b.until(`!!document.querySelector('.tip-owed-link')`)); await b.ev(`document.querySelector('.tip-owed-link').click()`); assert.ok(await b.until(`!!document.querySelector('.tip-detailtop')`)); });
  const timer = still([['[data-name="In circle"]{padding-left:9px}', /centre: “30.*min” .*too far right/]]);
  const dot = still([['html .fx-h[data-name="Menu chip"] > .marker.mk-one{align-self:flex-start!important}', /icon: .*too high beside/]]);
  const whatIf = async (b) => { if (await b.until(`!!document.querySelector('.yr-try')`, 2000)) await b.ev(`document.querySelector('.yr-try').click()`); }; // (none in the year's last week)
  try {
    await Promise.all([
      run({ look: 'mise', width: 402 }, [['/', dot], '/recipe/seared-scallops', '/spirit/gin', '/allergen-guide', ['/tips/owed', owed], '/tips?view=year', ['/tips?view=year', whatIf], '/tips?view=year&details=1']),
      run({ look: 'mise', width: 402, role: 'manager', mode: 'dark' }, [['/recipe/seared-scallops', edit], '/the-bar/wine', '/admin', '/admin/people', '/prep', '/tips?view=year']),
      run({ look: 'baldwin', width: 402 }, [['/cleanliness', timer], '/food-matrix', '/classic/martini', '/quizzes', '/tips?view=year']),
      run({ look: 'baldwin', width: 1440, role: 'manager' }, ['/', '/cleanliness', '/step-1/greet', '/admin']),
      run({ look: 'jbaldwins', width: 402 }, ['/sommelier-program', '/steps-of-service', '/tips']),
    ]);
  } finally { server.kill(); await sleep(300); try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* busy */ } }
});
