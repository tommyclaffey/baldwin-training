// Billing (Dec 18, server/billing.mjs): built switched off. Off: owners see "free for now", nothing can start. On (a fake
// Stripe here): prices from Stripe, Checkout with the plan's price, the Customer Portal, and webhooks checked by signature
// that set the status, the renewal date and (while live) the plan. Managers and staff never see billing.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { giveAccount, startServer } from './helpers.mjs';

const dirOff = fs.mkdtempSync(path.join(os.tmpdir(), 'bt-bill-off-')), dirOn = fs.mkdtempSync(path.join(os.tmpdir(), 'bt-bill-on-'));
const SECRET = 'whsec_test_123';
let OFF, ON; const servers = []; let fake; const calls = [];
before(async () => {
  fake = http.createServer((req, res) => {
    let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => {
      calls.push({ method: req.method, url: req.url, body: new URLSearchParams(b), auth: req.headers.authorization });
      const send = (o) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (req.url.startsWith('/v1/prices/price_found')) return send({ id: 'price_found', unit_amount: 9900, currency: 'usd', recurring: { interval: 'month' } });
      if (req.url.startsWith('/v1/prices/price_custom')) return send({ id: 'price_custom', unit_amount: 14900, currency: 'usd', recurring: { interval: 'month' } });
      if (req.url === '/v1/customers') return send({ id: 'cus_123' });
      if (req.url === '/v1/checkout/sessions') return send({ id: 'cs_1', url: 'https://checkout.stripe.test/cs_1' });
      if (req.url === '/v1/billing_portal/sessions') return send({ id: 'bps_1', url: 'https://billing.stripe.test/p_1' });
      res.writeHead(404); res.end('{}');
    });
  });
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  const env = { OWNER_EMAIL: 'owner@bill.test', SUPERADMIN_EMAIL: 'tommy@bill.test', RESEND_API_KEY: '', MAIL_FROM: '', PREP_WEEKLY: 'off' };
  for (const [d, extra] of [[dirOff, {}], [dirOn, { STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: SECRET, STRIPE_PRICE_FOUNDATION: 'price_found', STRIPE_PRICE_CUSTOM_BRAND: 'price_custom', STRIPE_API_URL: `http://127.0.0.1:${fake.address().port}`, STRIPE_TRIAL_DAYS: '14' }]]) {
    giveAccount(d); const s = await startServer({ DATA_DIR: d, ...env, ...extra }); servers.push(s.server);
    if (d === dirOff) OFF = s.base; else ON = s.base;
  }
});
after(() => { for (const s of servers) s.kill(); fake?.close(); for (const d of [dirOff, dirOn]) fs.rmSync(d, { recursive: true, force: true }); });

let ipN = 10;
function person(base) {
  const ip = `10.59.${Math.floor(ipN / 250)}.${(ipN++ % 250) + 1}`; const p = { jar: '' };
  p.call = async (u, { method = 'GET', body, headers = {}, raw } = {}) => {
    const res = await fetch(base() + u, { method, headers: { 'Content-Type': 'application/json', 'X-BT': '1', 'X-Forwarded-For': ip, ...(p.jar ? { Cookie: p.jar } : {}), ...headers }, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
    const set = res.headers.get('set-cookie'); if (set) p.jar = set.split(';')[0];
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  return p;
}
const sign = (raw, t = Math.floor(Date.now() / 1000)) => `t=${t},v1=${crypto.createHmac('sha256', SECRET).update(`${t}.${raw}`).digest('hex')}`;
const ownerOff = person(() => OFF), ownerOn = person(() => ON), staffOn = person(() => ON);
const signUp = (p) => p.call('/api/sign-up', { method: 'POST', body: { name: 'Ivy Okonjo', email: 'ivy@bill.test', password: 'a short sentence works', company: 'Ironbark Hospitality', slug: 'ironbark', store: 'Ironbark Kitchen', state: 'Ohio', size: '1', plan: 'foundation' } });

test('setup: a signed-up restaurant on each server', async () => {
  for (const base of [() => OFF, () => ON]) assert.equal((await person(base).call('/api/setup', { method: 'POST', body: { name: 'Odile Owner', email: 'owner@bill.test', password: 'owner-pass-1' } })).status, 200);
  assert.equal((await signUp(ownerOff)).status, 200); assert.equal((await signUp(ownerOn)).status, 200);
  const code = (await ownerOn.call('/api/team')).data.company.joinCode;
  assert.equal((await staffOn.call('/api/join', { method: 'POST', body: { code, name: 'Rafe Lindqvist', email: 'rafe@bill.test', password: 'rafe-pass-001' } })).status, 200);
});

test('off: free for now, nothing can start, nothing goes to Stripe', async () => {
  const b = (await ownerOff.call('/api/billing')).data;
  assert.deepEqual([b.on, b.plan, b.status, b.subscribed, b.prices], [false, 'foundation', null, false, null]);
  assert.equal((await ownerOff.call('/api/billing/checkout', { method: 'POST', body: { plan: 'foundation' } })).status, 409);
  assert.equal((await ownerOff.call('/api/billing/portal', { method: 'POST', body: {} })).status, 409);
  assert.equal(calls.length, 0);
});

test('on: owners only; prices from Stripe; Checkout with the plan’s price and a trial; the portal', async () => {
  assert.equal((await staffOn.call('/api/billing')).status, 403);
  assert.equal((await person(() => ON).call('/api/billing')).status, 401);
  const b = (await ownerOn.call('/api/billing')).data;
  assert.equal(b.on, true); assert.equal(b.prices.foundation.amount, 9900); assert.equal(b.prices['custom-brand'].amount, 14900); assert.equal(b.trialDays, 14);
  assert.equal((await ownerOn.call('/api/billing/checkout', { method: 'POST', body: { plan: 'gold' } })).status, 400);
  const r = await ownerOn.call('/api/billing/checkout', { method: 'POST', body: { plan: 'custom-brand' } });
  assert.equal(r.status, 200); assert.equal(r.data.url, 'https://checkout.stripe.test/cs_1');
  const cust = calls.find((c) => c.url === '/v1/customers'), cs = calls.find((c) => c.url === '/v1/checkout/sessions');
  assert.equal(cust.auth, 'Bearer sk_test_x'); assert.equal(cust.body.get('name'), 'Ironbark Hospitality');
  assert.equal(cs.body.get('mode'), 'subscription'); assert.equal(cs.body.get('customer'), 'cus_123');
  assert.equal(cs.body.get('line_items[0][price]'), 'price_custom'); assert.equal(cs.body.get('line_items[0][quantity]'), '1');
  assert.equal(cs.body.get('subscription_data[trial_period_days]'), '14');
  assert.match(cs.body.get('success_url'), /\/admin\/billing\?done=1$/);
  assert.equal((await ownerOn.call('/api/billing/portal', { method: 'POST', body: {} })).data.url, 'https://billing.stripe.test/p_1');
});

test('webhooks: checked by signature; they set the status, renewal and (while live) the plan', async () => {
  const d = new DatabaseSync(path.join(dirOn, 'baldwin.db')); const co = d.prepare("SELECT id FROM companies WHERE slug = 'ironbark'").get(); d.close();
  const post = (ev, sig) => fetch(ON + '/api/stripe/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Stripe-Signature': sig ?? sign(ev) }, body: ev });
  const done = JSON.stringify({ type: 'checkout.session.completed', data: { object: { client_reference_id: String(co.id), customer: 'cus_123', subscription: 'sub_9' } } });
  assert.equal((await post(done, 't=1,v1=00')).status, 400, 'bad signature');
  assert.equal((await post(done, sign(done, Math.floor(Date.now() / 1000) - 3600))).status, 400, 'too old');
  assert.equal((await post(done)).status, 200);
  const end = Math.floor(Date.now() / 1000) + 30 * 86400;
  const upd = JSON.stringify({ type: 'customer.subscription.updated', data: { object: { id: 'sub_9', customer: 'cus_123', status: 'trialing', current_period_end: end, items: { data: [{ price: { id: 'price_custom' } }] } } } });
  assert.equal((await post(upd)).status, 200);
  let b = (await ownerOn.call('/api/billing')).data;
  assert.deepEqual([b.status, b.subscribed, b.plan], ['trialing', true, 'custom-brand']);
  assert.equal(b.periodEnd.slice(0, 10), new Date(end * 1000).toISOString().slice(0, 10));
  const gone = JSON.stringify({ type: 'customer.subscription.deleted', data: { object: { id: 'sub_9', customer: 'cus_123', status: 'canceled', items: { data: [{ price: { id: 'price_custom' } }] } } } });
  assert.equal((await post(gone)).status, 200);
  b = (await ownerOn.call('/api/billing')).data;
  assert.deepEqual([b.status, b.subscribed, b.plan], ['canceled', false, 'custom-brand'], 'nothing locked or switched down on its own (Tommy’s call)');
});
