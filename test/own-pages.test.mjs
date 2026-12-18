// A store's own Our Story, written by its managers (Dec 17; Figma 09 · Idea Board → 57, approved by Tommy).
// API: a signed-up restaurant's Our Story starts empty (with a way in for managers), the path hides "read Our Story" (and
// the Floor Plan) while they're empty; only managers write it; what's sent is checked (website, photos only from the
// company's own uploads, limits); saving shows it and brings the path step back; clearing it empties it again; The
// Baldwin's designed book keeps its own; another company never sees this one's story.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { giveAccount, startServer } from './helpers.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bt-ownpages-'));
let BASE, server;
before(async () => {
  giveAccount(dir);
  ({ server, base: BASE } = await startServer({ DATA_DIR: dir, OWNER_EMAIL: 'owner@own.test', SUPERADMIN_EMAIL: 'tommy@own.test', RESEND_API_KEY: '', MAIL_FROM: '', PREP_WEEKLY: 'off' }));
});
after(() => { server?.kill(); fs.rmSync(dir, { recursive: true, force: true }); });

let ipN = 10;
function person() {
  const ip = `10.57.${Math.floor(ipN / 250)}.${(ipN++ % 250) + 1}`;
  const p = { jar: '' };
  p.call = async (u, { method = 'GET', body, raw, headers = {} } = {}) => {
    const res = await fetch(BASE + u, { method, headers: { 'Content-Type': 'application/json', 'X-BT': '1', 'X-Forwarded-For': ip, ...(p.jar ? { Cookie: p.jar } : {}), ...headers },
      body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
    const set = res.headers.get('set-cookie'); if (set) p.jar = set.split(';')[0];
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  return p;
}
const db = () => new DatabaseSync(path.join(dir, 'baldwin.db'));
const signUp = async (p, n) => {
  const r = await p.call('/api/sign-up', { method: 'POST', body: { name: `Owner ${n}`, email: `owner${n}@own.test`, password: 'a short sentence works', company: `Group ${n}`, slug: `group-${n}`, store: `Kitchen ${n}`, state: 'Ohio', size: '1', plan: 'foundation' } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
};
const pageFor = async (p, slug) => { const idx = (await p.call('/api/index')).data; const e = (Array.isArray(idx) ? idx : idx.index || idx.entries).find((x) => x.slug === slug); return (await p.call('/api/page/' + e.file)).data; };
const pathIds = async (p) => (await p.call('/api/path')).data.paths.flatMap((x) => x.stages.flatMap((s) => s.steps.map((st) => st.id)));
const photo = async (p, name) => { const r = await p.call('/api/media/upload', { method: 'POST', raw: Buffer.from('not really a photo'), headers: { 'Content-Type': 'image/jpeg', 'X-Filename': name } }); assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data.url || r.data.media?.url; };

const owner = person(), staff = person(), other = person();
const good = { headline: 'Bread, fire and a long table', body: 'Ironbark Kitchen started in 2019 with one wood oven.\n\nWe bake every loaf here.', website: 'ironbarkkitchen.com', people: [{ name: 'Ivy Okonjo', role: 'Owner' }, { name: '', role: '' }], photos: [] };

test('setup: company 1 (set up by hand), two restaurants that signed themselves up, a Server who joined with the code', async () => {
  assert.equal((await person().call('/api/setup', { method: 'POST', body: { name: 'Odile Owner', email: 'owner@own.test', password: 'owner-pass-1' } })).status, 200);
  await signUp(owner, 1); await signUp(other, 2);
  const code = (await owner.call('/api/team')).data.company.joinCode;
  assert.equal((await staff.call('/api/join', { method: 'POST', body: { code, name: 'Rafe Lindqvist', email: 'rafe@own.test', password: 'rafe-pass-001' } })).status, 200);
  const d = db(); d.prepare("UPDATE users SET jobs = '[\"server\"]' WHERE email = 'rafe@own.test'").run(); d.close();
});

test('empty to start: the page says so (with a way in for managers) and the path skips Our Story and the Floor Plan', async () => {
  const pg = await pageFor(owner, 'our-story');
  assert.ok(pg.empty, 'empty page'); assert.equal(pg.empty.edit, 'story'); assert.equal(pg.story, undefined);
  const ids = await pathIds(staff);
  assert.ok(ids.length > 10, 'the Server path is there');
  assert.ok(!ids.includes('page:our-story'), 'Our Story hidden while empty');
  assert.ok(!ids.includes('page:floor-plan'), 'the Floor Plan hidden while empty');
  assert.ok(ids.includes('page:steps-of-service'), 'shared pages stay');
  assert.equal((await staff.call('/api/own/our-story')).data.story, null);
});

test('only managers write it, and what they send is checked', async () => {
  assert.equal((await person().call('/api/own/our-story', { method: 'PUT', body: { story: good } })).status, 401, 'signed out');
  assert.equal((await staff.call('/api/own/our-story', { method: 'PUT', body: { story: good } })).status, 403, 'staff');
  const bad = async (story, re) => { const r = await owner.call('/api/own/our-story', { method: 'PUT', body: { story: { ...good, ...story } } }); assert.equal(r.status, 400, JSON.stringify(story)); assert.match(r.data.error, re); };
  await bad({ website: 'javascript:alert(1)' }, /web address/);
  await bad({ website: 'not a site' }, /web address/);
  await bad({ photos: ['https://example.com/x.jpg'] }, /photos couldn’t be found/);
  await bad({ photos: ['/media/../baldwin.db'] }, /photos couldn’t be found/);
  const theirs = await photo(other, 'their-room.jpg');
  await bad({ photos: [theirs] }, /photos couldn’t be found/, 'another company’s upload');
  await bad({ body: 'x'.repeat(6001) }, /too long/);
  await bad({ people: [{ name: '', role: 'Chef' }] }, /needs a name/);
  const mine = await Promise.all(['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg'].map((n) => photo(owner, n)));
  await bad({ photos: mine }, /Up to 3 photos/);
});

test('saved: the page shows it to everyone, the path brings the step back, it’s logged; another company never sees it', async () => {
  const mine = await photo(owner, 'room.jpg');
  const r = await owner.call('/api/own/our-story', { method: 'PUT', body: { story: { ...good, photos: [mine] } } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(r.data.story.paragraphs, ['Ironbark Kitchen started in 2019 with one wood oven.', 'We bake every loaf here.']);
  assert.equal(r.data.story.website, 'https://ironbarkkitchen.com/');
  assert.deepEqual(r.data.story.people, [{ name: 'Ivy Okonjo', role: 'Owner' }], 'the blank row is dropped');
  const pg = await pageFor(staff, 'our-story');
  assert.equal(pg.empty, undefined); assert.equal(pg.story.headline, good.headline); assert.deepEqual(pg.story.photos, [mine]);
  assert.ok((await pathIds(staff)).includes('page:our-story'), 'the step is back');
  assert.ok(!(await pathIds(staff)).includes('page:floor-plan'), 'the Floor Plan is still empty');
  const d = db(); const log = d.prepare("SELECT detail FROM audit WHERE action = 'saved our story' ORDER BY id DESC").get(); d.close();
  assert.match(log.detail, /Kitchen 1 · Bread, fire and a long table/);
  const theirs = await pageFor(other, 'our-story');
  assert.ok(theirs.empty, 'company 2 still has its own empty page'); assert.equal((await other.call('/api/own/our-story')).data.story, null);
});

test('clearing it empties the page and hides the step again', async () => {
  const r = await owner.call('/api/own/our-story', { method: 'PUT', body: { story: { headline: '', body: '', photos: [], people: [], website: '' } } });
  assert.equal(r.status, 200); assert.equal(r.data.story, null);
  assert.ok((await pageFor(owner, 'our-story')).empty);
  assert.ok(!(await pathIds(staff)).includes('page:our-story'));
});

test('The Baldwin’s designed book keeps its own Our Story', async () => {
  const o = person(); assert.equal((await o.call('/api/login', { method: 'POST', body: { email: 'owner@own.test', password: 'owner-pass-1' } })).status, 200);
  const d = db(); const st = d.prepare('SELECT book_ready FROM stores WHERE company_id = 1 ORDER BY id LIMIT 1').get(); d.close();
  const r = await o.call('/api/own/our-story', { method: 'PUT', body: { story: good } });
  if (st?.book_ready) assert.equal(r.status, 409); else assert.equal(r.status, 200, 'a store without a designed book writes its own');
});

/* ---- The Floor Plan (Dec 18, Idea Board 57 B) ---- */
const png = async (w = 800, h = 600) => (await import('sharp')).default({ create: { width: w, height: h, channels: 3, background: '#F4F1ED' } }).png().toBuffer();
const plan = async (p, name, w, h) => { const r = await p.call('/api/media/upload', { method: 'POST', raw: await png(w, h), headers: { 'Content-Type': 'image/png', 'X-Filename': name } }); assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data.url; };
const room = (image) => ({ image, sections: [{ id: 's1', name: 'Servers 1' }, { id: 's2', name: 'Bar' }], tables: [{ n: '1', x: 0.2, y: 0.3, s: 's1' }, { n: '2', x: 0.4, y: 0.3, s: 's1' }, { n: '21', x: 0.7, y: 0.8, s: 's2' }, { n: '9', x: 0.5, y: 0.5, s: null }] });

test('Floor Plan: empty to start (a way in for managers), hidden from the path', async () => {
  const pg = await pageFor(owner, 'floor-plan');
  assert.ok(pg.empty); assert.equal(pg.empty.edit, 'floor'); assert.equal(pg.floor, undefined);
  assert.ok(!(await pathIds(staff)).includes('page:floor-plan'));
  assert.equal((await staff.call('/api/own/floor-plan')).data.floor, null);
});

test('Floor Plan: only managers build it, and what they send is checked', async () => {
  const mine = await plan(owner, 'room.png', 800, 600);
  assert.equal((await staff.call('/api/own/floor-plan', { method: 'PUT', body: { floor: room(mine) } })).status, 403, 'staff');
  assert.equal((await person().call('/api/own/floor-plan', { method: 'PUT', body: { floor: room(mine) } })).status, 401, 'signed out');
  const bad = async (floor, re) => { const r = await owner.call('/api/own/floor-plan', { method: 'PUT', body: { floor } }); assert.equal(r.status, 400, JSON.stringify(floor).slice(0, 120)); assert.match(r.data.error, re); };
  await bad(room(await plan(other, 'theirs.png')), /couldn’t be found/);
  await bad(room('/media/../../baldwin.db'), /couldn’t be found/);
  const video = (await owner.call('/api/media/upload', { method: 'POST', raw: Buffer.from('not a video'), headers: { 'Content-Type': 'video/mp4', 'X-Filename': 'v.mp4' } })).data.url;
  await bad(room(video), /couldn’t be found/, 'a video isn’t a plan');
  await bad({ ...room(mine), tables: [{ n: '1', x: 0.1, y: 0.1, s: 's1' }, { n: '1', x: 0.2, y: 0.2, s: 's1' }] }, /on the plan twice/);
  await bad({ ...room(mine), tables: [{ n: '1', x: 1.4, y: 0.1, s: 's1' }] }, /off the plan/);
  await bad({ ...room(mine), tables: [{ n: '1', x: 0.1, y: 0.1, s: 'zz' }] }, /section is gone/);
  await bad({ ...room(mine), tables: [{ n: 'table twelve', x: 0.1, y: 0.1, s: null }] }, /up to 6 letters or numbers/);
  await bad({ ...room(mine), sections: [{ id: 's1', name: 'Bar' }, { id: 's2', name: 'bar' }], tables: [] }, /two sections called/);
  await bad({ ...room(mine), sections: [{ id: 's1', name: '' }], tables: [] }, /needs a name/);
});

test('Floor Plan: saved, it shows to staff with its size read from the photo; the path brings it back; Tonight’s Sections takes its sections', async () => {
  const mine = await plan(owner, 'room.png', 1200, 800);
  const r = await owner.call('/api/own/floor-plan', { method: 'PUT', body: { floor: room(mine) } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual([r.data.floor.w, r.data.floor.h, r.data.floor.tables.length, r.data.floor.sections.length], [1200, 800, 4, 2]);
  const pg = await pageFor(staff, 'floor-plan');
  assert.equal(pg.empty, undefined); assert.equal(pg.floor.image, mine);
  assert.ok((await pathIds(staff)).includes('page:floor-plan'), 'the step is back');
  const d = db(); const log = d.prepare("SELECT detail FROM audit WHERE action = 'saved floor plan' ORDER BY id DESC").get(); d.close();
  assert.match(log.detail, /4 tables in 2 sections/);
  // Tonight's Sections: the store's own section names; anything else is refused; staff read it
  assert.equal((await owner.call('/api/sections', { method: 'PUT', body: { slot: 'Servers 1', name: 'Rafe Lindqvist' } })).status, 200);
  assert.equal((await owner.call('/api/sections', { method: 'PUT', body: { slot: 'Patio 9', name: 'Nobody' } })).status, 400);
  assert.equal((await staff.call('/api/sections')).data.names['Servers 1'], 'Rafe Lindqvist');
  assert.equal((await staff.call('/api/sections', { method: 'PUT', body: { slot: 'Servers 1', name: 'Me' } })).status, 403);
  // another company: still empty, and its sections can't use this store's names
  assert.ok((await pageFor(other, 'floor-plan')).empty);
  assert.equal((await other.call('/api/sections', { method: 'PUT', body: { slot: 'Bar', name: 'X' } })).status, 400);
});

test('Floor Plan: no photo empties it again', async () => {
  const r = await owner.call('/api/own/floor-plan', { method: 'PUT', body: { floor: { image: '' } } });
  assert.equal(r.status, 200); assert.equal(r.data.floor, null);
  assert.ok((await pageFor(owner, 'floor-plan')).empty);
  assert.ok(!(await pathIds(staff)).includes('page:floor-plan'));
});
