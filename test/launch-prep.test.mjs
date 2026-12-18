// Launch prep (Dec 18; vault › Apps/The Baldwin Training Book/(C) Mise — Launch Audit (Dec 16 2026)).
//   • Sign-up's daily cap while email is off (SIGNUP_DAILY_CAP): over it, people are asked to write in; the Error Log counts it.
//   • Your tips, your data: Download My Tips (a ZIP of only your own) and Delete My Tips (type DELETE; what the restaurant
//     still owes you stays on its list, without your notes).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { giveAccount, startServer } from './helpers.mjs';
import { unzip } from '../server/zip.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bt-prep-'));
let BASE, server;
before(async () => { giveAccount(dir); ({ server, base: BASE } = await startServer({ DATA_DIR: dir, OWNER_EMAIL: 'owner@prep.test', SUPERADMIN_EMAIL: 'tommy@prep.test', RESEND_API_KEY: '', MAIL_FROM: '', PREP_WEEKLY: 'off', SIGNUP_DAILY_CAP: '2' })); });
after(() => { server?.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
let ipN = 10;
function person() {
  const ip = `10.58.${Math.floor(ipN / 250)}.${(ipN++ % 250) + 1}`; const p = { jar: '' };
  p.call = async (u, { method = 'GET', body } = {}) => {
    const res = await fetch(BASE + u, { method, headers: { 'Content-Type': 'application/json', 'X-BT': '1', 'X-Forwarded-For': ip, ...(p.jar ? { Cookie: p.jar } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.get('set-cookie'); if (set) p.jar = set.split(';')[0];
    const type = res.headers.get('content-type') || '';
    return { status: res.status, type, disposition: res.headers.get('content-disposition'), data: type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) };
  };
  return p;
}
const db = () => new DatabaseSync(path.join(dir, 'baldwin.db'));
const signUp = (p, n) => p.call('/api/sign-up', { method: 'POST', body: { name: `Owner ${n}`, email: `o${n}@prep.test`, password: 'a short sentence works', company: `Group ${n}`, slug: `group-${n}`, store: `Kitchen ${n}`, state: 'Ohio', size: '1', plan: 'foundation' } });
const owner = person(), ana = person(), ben = person();

test('setup', async () => {
  assert.equal((await person().call('/api/setup', { method: 'POST', body: { name: 'Odile Owner', email: 'owner@prep.test', password: 'owner-pass-1' } })).status, 200);
});

test('sign-up: at most SIGNUP_DAILY_CAP new restaurants a day while email is off; the Error Log counts the rest', async () => {
  assert.equal((await signUp(owner, 1)).status, 200);
  assert.equal((await signUp(person(), 2)).status, 200);
  const r = await signUp(person(), 3);
  assert.equal(r.status, 429); assert.match(r.data.error, /write to us/i);
  assert.equal((await signUp(person(), 4)).status, 429);
  const d = db(); const e = d.prepare("SELECT count, message FROM errors WHERE path = 'sign-up daily cap'").get(); d.close();
  assert.equal(e.count, 2); assert.match(e.message, /2 new restaurants in 24 hours/);
});

test('Download My Tips: a ZIP of only your own; Delete My Tips: type DELETE, shifts and settings go, owed items stay without notes', async () => {
  const code = (await owner.call('/api/team')).data.company.joinCode;
  for (const [p, n] of [[ana, 'Ana Brightwater'], [ben, 'Ben Okoro']]) assert.equal((await p.call('/api/join', { method: 'POST', body: { code, name: n, email: n.split(' ')[0].toLowerCase() + '@prep.test', password: 'join-pass-0011' } })).status, 200);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Detroit' });
  assert.equal((await ana.call('/api/tips/shifts', { method: 'POST', body: { day: today, part: 'dinner', position: 'Server', total: '295', tipout: '29', hours: '6', note: 'Patio secret note' } })).status, 200);
  assert.equal((await ben.call('/api/tips/shifts', { method: 'POST', body: { day: today, part: 'lunch', total: '777' } })).status, 200);
  const ow = await ana.call('/api/tips/owed', { method: 'POST', body: { day: today, part: 'dinner', reason: 'other', label: 'Private party gratuity', amount: '60', note: 'Split from the 7:30 party' } });
  assert.equal(ow.status, 200);
  assert.equal((await person().call('/api/tips/export')).status, 401);
  const z = await ana.call('/api/tips/export');
  assert.equal(z.status, 200); assert.match(z.type, /application\/zip/); assert.match(z.disposition, /my-tips-\d{4}-\d{2}-\d{2}\.zip/);
  const files = Object.fromEntries([...unzip(z.data)].map(([n, b]) => [n, b.toString('utf8')]));
  assert.deepEqual(Object.keys(files).sort(), ['README.txt', 'owed.csv', 'owed_payments.csv', 'shifts.csv', 'year_settings.json']);
  assert.match(files['shifts.csv'], /295\.00,29\.00,6\.00,Patio secret note/);
  assert.doesNotMatch(files['shifts.csv'], /777/, 'only your own');
  assert.match(files['owed.csv'], /Private party gratuity,60\.00,0\.00,Split from the 7:30 party/);
  // delete
  assert.equal((await ana.call('/api/tips/delete-mine', { method: 'POST', body: { confirm: 'yes' } })).status, 400);
  const del = await ana.call('/api/tips/delete-mine', { method: 'POST', body: { confirm: 'delete' } });
  assert.equal(del.status, 200); assert.equal(del.data.shifts, 1);
  const d = db();
  const anaId = d.prepare("SELECT id FROM users WHERE email = 'ana@prep.test'").get().id;
  assert.equal(d.prepare('SELECT COUNT(*) n FROM tip_shifts WHERE user_id = ?').get(anaId).n, 0);
  const o = d.prepare('SELECT note, amount_cents FROM tip_owed WHERE user_id = ?').get(anaId);
  assert.deepEqual([o.note, o.amount_cents], [null, 6000], 'the restaurant’s record stays, without her note');
  assert.equal(d.prepare("SELECT COUNT(*) n FROM tip_shifts WHERE total_cents = 77700").get().n, 1, 'Ben’s are untouched');
  const log = d.prepare("SELECT detail FROM audit WHERE action = 'deleted their own tips'").get(); d.close();
  assert.ok(log && !/\d/.test(log.detail), 'logged without numbers');
});
