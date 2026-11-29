// Variety inside one quiz (Nov 28). Tommy: "there are a lot of repeat answers for the quizzes". On The Baldwin's real book
// 43% of quizzes had the same right answer twice (one question gave another away) and 27% asked the same four choices
// twice (Shaken / Stirred / Built / Blended). Now no two questions in a quiz share a right answer or 3 of their 4 choices,
// unless the topic is too small to fill a short quiz without them.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { varied } from '../server/quiz.mjs';
import { giveAccount, startServer } from './helpers.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bt-quizvar-'));
let BASE, server;
before(async () => {
  giveAccount(dir);
  ({ server, base: BASE } = await startServer({ ...process.env, DATA_DIR: dir, OWNER_EMAIL: 'owner@quizvar.test', SUPERADMIN_EMAIL: 'super@quizvar.test' }));
});
after(() => { server.kill(); fs.rmSync(dir, { recursive: true, force: true }); });

let jar = '';
const call = async (p, { method = 'GET', body } = {}) => {
  const res = await fetch(BASE + p, { method, headers: { 'Content-Type': 'application/json', 'X-BT': '1', ...(jar ? { Cookie: jar } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const set = res.headers.get('set-cookie'); if (set) jar = set.split(';')[0];
  return { status: res.status, data: await res.json().catch(() => null) };
};
const norm = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9%$.]+/g, ' ').trim();
const clashes = (qs) => {
  const out = [];
  for (let i = 0; i < qs.length; i++) for (let j = i + 1; j < qs.length; j++) {
    const a = qs[i], b = qs[j];
    const A = new Set(a.options.map(norm));
    if (norm(a.options[a.answer]) === norm(b.options[b.answer]) || b.options.filter((o) => A.has(norm(o))).length >= 3) out.push([a.q, b.q]);
  }
  return out;
};

test('varied(): skips a question that repeats a right answer or 3 of 4 choices, fills up only when it has to', () => {
  const q = (text, options, answer = 0) => ({ q: text, options, answer });
  const shaken1 = q('How is the Daiquiri made?', ['Shaken', 'Stirred', 'Built in the glass', 'Blended']);
  const shaken2 = q('How is the Gimlet made?', ['Stirred', 'Shaken', 'Blended', 'Built in the glass'], 1);
  const glass = q('Which glass is the Daiquiri in?', ['Coupe', 'Rocks', 'Flute', 'Highball']);
  const sameAnswer = q('Which glass is the Gimlet in?', ['Coupe', 'Mule mug', 'Julep cup', 'Snifter']);
  const other = q('Which spirit is in the Gimlet?', ['Gin', 'Rum', 'Vodka', 'Tequila']);
  assert.deepEqual(varied([shaken1, shaken2, glass, sameAnswer, other], 3), [shaken1, glass, other]);
  // a quiz is never short: with nothing else left, the clashing ones come back
  assert.equal(varied([shaken1, shaken2, glass, sameAnswer], 4).length, 4);
  // ...unless the caller allows a shorter quiz (a small topic)
  assert.equal(varied([shaken1, shaken2, glass, sameAnswer], 4, [], { fill: 2 }).length, 2);
});

test('every quiz in the catalog: no two questions give each other away', async () => {
  assert.equal((await call('/api/setup', { method: 'POST', body: { name: 'Odette Owner', email: 'owner@quizvar.test', password: 'long-enough-1' } })).status, 200);
  const cat = (await call('/api/quiz/catalog')).data;
  const ids = [...new Set((cat.quizzes || []).map((x) => x.id).filter(Boolean))];
  assert.ok(ids.length > 10, 'the catalog has quizzes');
  let checked = 0;
  for (const id of ids) {
    const runs = [];
    for (let k = 0; k < 4; k++) { const r = await call('/api/quiz/start', { method: 'POST', body: { quiz: id } }); if (r.status === 200) runs.push(r.data); }
    // a quiz that is every question in its topic (a Study Guide's cards) always has the same set: it keeps them all
    if (runs.length < 2 || runs.every((r) => [...r.items].sort().join() === [...runs[0].items].sort().join())) continue;
    for (const r of runs) {
      const qs = r.items.map((ref) => r.questions[ref]);
      if (qs.length <= 5) continue; // too few clash-free questions to fill a short quiz without them
      assert.deepEqual(clashes(qs), [], `${r.title}: two questions share a right answer or most of their choices`);
      checked++;
    }
  }
  assert.ok(checked > 20, `checked ${checked} quizzes`);
});
