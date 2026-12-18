// Billing with Stripe (Dec 18; launch audit: "Claude builds it switched off"). Prices aren't set yet (a Chess Move for
// Tommy), so this is built and off: nothing charges, nothing locks, and the Billing page says "free while we set prices".
//
// It turns on when all four Railway variables are set (docs/billing.md has the steps):
//   STRIPE_SECRET_KEY        the account's secret key (sk_live_… or sk_test_…)
//   STRIPE_WEBHOOK_SECRET    the signing secret of the webhook endpoint https://www.miseacademy.app/api/stripe/webhook
//   STRIPE_PRICE_FOUNDATION  the Price id for the Foundation plan (price_…)
//   STRIPE_PRICE_CUSTOM_BRAND  the Price id for Custom Brand
// Optional: STRIPE_PER_STORE=1 (quantity = the company's open stores, for per-location pricing), STRIPE_TRIAL_DAYS=14.
//
// How it works, without the Stripe library (fetch + form encoding, so no new dependency):
//   • An owner presses Start Subscription → Stripe Checkout (Stripe's own page takes the card; card numbers never touch Mise).
//   • Stripe tells us what happened through the webhook (signature checked, HMAC-SHA256): the company's customer and
//     subscription, its status (trialing, active, past_due, canceled…), the renewal date and the plan, by its Price id.
//     A paid plan sets companies.plan, so Custom Brand turns on the company's own look (server/looks.mjs).
//   • Manage Billing → Stripe's Customer Portal (card, invoices, cancel).
//   • What happens when a payment fails or a subscription ends is Tommy's call, so nothing is locked here: the status shows
//     on the Billing page and in Super Admin.
import crypto from 'node:crypto';
import { now } from './db.mjs';

export function migrateBilling(db) {
  const cols = db.prepare('PRAGMA table_info(companies)').all().map((c) => c.name);
  for (const [c, type] of [['stripe_customer', 'TEXT'], ['stripe_subscription', 'TEXT'], ['billing_status', 'TEXT'], ['billing_price', 'TEXT'], ['billing_period_end', 'TEXT'], ['billing_updated_at', 'TEXT']])
    if (!cols.includes(c)) db.exec(`ALTER TABLE companies ADD COLUMN ${c} ${type}`);
}

const PRICE_ENV = { foundation: 'STRIPE_PRICE_FOUNDATION', 'custom-brand': 'STRIPE_PRICE_CUSTOM_BRAND' };
export const priceFor = (plan) => process.env[PRICE_ENV[plan]] || null;
const planForPrice = (price) => Object.keys(PRICE_ENV).find((p) => priceFor(p) && priceFor(p) === price) || null;
export const billingOn = () => !!(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET && priceFor('foundation') && priceFor('custom-brand'));
const API = () => (process.env.STRIPE_API_URL || 'https://api.stripe.com').replace(/\/$/, '');

/** Stripe's form encoding: { a: { b: [ { c: 1 } ] } } → a[b][0][c]=1 */
export function formOf(obj, pre = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = pre ? `${pre}[${k}]` : k;
    if (typeof v === 'object') formOf(v, key, out); else out.append(key, String(v));
  }
  return out;
}
async function stripe(method, path, params) {
  const res = await fetch(API() + path + (method === 'GET' && params ? '?' + formOf(params) : ''), {
    method, headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`, 'Content-Type': 'application/x-www-form-urlencoded', 'Stripe-Version': '2024-06-20' },
    body: method === 'GET' ? undefined : formOf(params || {}),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(d?.error?.message || `Stripe said ${res.status}`), { status: 502 });
  return d;
}

/* ---- prices, as people see them (read from Stripe, kept for an hour) ---- */
let prices = { at: 0, list: null };
async function priceList() {
  if (prices.list && Date.now() - prices.at < 3600e3) return prices.list;
  const list = {};
  for (const plan of Object.keys(PRICE_ENV)) {
    try { const p = await stripe('GET', `/v1/prices/${encodeURIComponent(priceFor(plan))}`); list[plan] = { amount: p.unit_amount, currency: p.currency, interval: p.recurring?.interval || null, perStore: process.env.STRIPE_PER_STORE === '1' }; }
    catch { list[plan] = null; }
  }
  prices = { at: Date.now(), list };
  return list;
}

/** What the Billing page shows an owner. */
export async function billingFor(db, companyId) {
  const co = db.prepare('SELECT id, name, plan, demo, stripe_customer, stripe_subscription, billing_status, billing_price, billing_period_end FROM companies WHERE id = ?').get(companyId);
  const stores = db.prepare('SELECT COUNT(*) n FROM stores WHERE company_id = ? AND deleted_at IS NULL').get(companyId).n;
  const on = billingOn() && !co.demo;
  return {
    on, plan: co.plan || 'foundation', status: co.billing_status || null, periodEnd: co.billing_period_end || null,
    subscribed: !!co.stripe_subscription && !['canceled', 'incomplete_expired'].includes(co.billing_status || ''),
    hasCustomer: !!co.stripe_customer, stores, prices: on ? await priceList() : null, trialDays: Number(process.env.STRIPE_TRIAL_DAYS) || 0,
  };
}

/** Start Subscription: a Stripe Checkout page for the plan. → its address */
export async function startCheckout(db, { companyId, user, plan, appUrl }) {
  if (!billingOn()) throw Object.assign(new Error('Billing isn’t switched on yet. Mise is free while we set prices.'), { status: 409 });
  if (!PRICE_ENV[plan]) throw Object.assign(new Error('Pick Foundation or Custom Brand.'), { status: 400 });
  const co = db.prepare('SELECT * FROM companies WHERE id = ?').get(companyId);
  if (co.demo) throw Object.assign(new Error('Demos don’t have billing.'), { status: 409 });
  let customer = co.stripe_customer;
  if (!customer) {
    customer = (await stripe('POST', '/v1/customers', { name: co.name, email: user.email || undefined, metadata: { company_id: co.id } })).id;
    db.prepare('UPDATE companies SET stripe_customer = ?, billing_updated_at = ? WHERE id = ?').run(customer, now(), co.id);
  }
  const stores = db.prepare('SELECT COUNT(*) n FROM stores WHERE company_id = ? AND deleted_at IS NULL').get(co.id).n;
  const trial = Number(process.env.STRIPE_TRIAL_DAYS) || 0;
  const s = await stripe('POST', '/v1/checkout/sessions', {
    mode: 'subscription', customer, client_reference_id: String(co.id), allow_promotion_codes: 'true',
    line_items: [{ price: priceFor(plan), quantity: process.env.STRIPE_PER_STORE === '1' ? Math.max(1, stores) : 1 }],
    subscription_data: { metadata: { company_id: co.id }, ...(trial > 0 ? { trial_period_days: trial } : {}) },
    success_url: `${appUrl}/admin/billing?done=1`, cancel_url: `${appUrl}/admin/billing`,
  });
  return s.url;
}

/** Manage Billing: Stripe's Customer Portal (card, invoices, cancel). → its address */
export async function portalUrl(db, { companyId, appUrl }) {
  if (!billingOn()) throw Object.assign(new Error('Billing isn’t switched on yet.'), { status: 409 });
  const co = db.prepare('SELECT stripe_customer FROM companies WHERE id = ?').get(companyId);
  if (!co?.stripe_customer) throw Object.assign(new Error('Start a subscription first.'), { status: 409 });
  return (await stripe('POST', '/v1/billing_portal/sessions', { customer: co.stripe_customer, return_url: `${appUrl}/admin/billing` })).url;
}

/** Stripe-Signature: t=<seconds>,v1=<hex HMAC-SHA256 of "t.body">. True when one v1 matches and it's under 5 minutes old. */
export function verifySignature(raw, header, secret = process.env.STRIPE_WEBHOOK_SECRET, toleranceSec = 300) {
  if (!secret || !header) return false;
  const parts = Object.fromEntries(String(header).split(',').map((x) => x.split('=')).filter((x) => x.length === 2).map(([k, v]) => [k.trim(), v]));
  const sigs = String(header).split(',').filter((x) => x.trim().startsWith('v1=')).map((x) => x.trim().slice(3));
  const t = Number(parts.t);
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - t) > toleranceSec) return false;
  const want = crypto.createHmac('sha256', secret).update(`${t}.${raw}`).digest();
  return sigs.some((s) => { const got = Buffer.from(s, 'hex'); return got.length === want.length && crypto.timingSafeEqual(got, want); });
}

/** A verified webhook event → the company's billing columns (and its plan, while a subscription is live). → what changed */
export function applyEvent(db, ev) {
  const o = ev?.data?.object || {};
  const byCustomer = (c) => (c ? db.prepare('SELECT id FROM companies WHERE stripe_customer = ?').get(c)?.id : null);
  if (ev.type === 'checkout.session.completed') {
    const id = Number(o.client_reference_id) || byCustomer(o.customer);
    if (!id) return null;
    db.prepare('UPDATE companies SET stripe_customer = COALESCE(stripe_customer, ?), stripe_subscription = ?, billing_updated_at = ? WHERE id = ?').run(o.customer || null, o.subscription || null, now(), id);
    return { company: id, what: 'checkout completed' };
  }
  if (/^customer\.subscription\.(created|updated|deleted)$/.test(ev.type)) {
    const id = byCustomer(o.customer) || Number(o.metadata?.company_id) || null;
    if (!id) return null;
    const price = o.items?.data?.[0]?.price?.id || null;
    const status = ev.type.endsWith('deleted') ? 'canceled' : o.status || null;
    const end = o.current_period_end ? new Date(o.current_period_end * 1000).toISOString() : (o.items?.data?.[0]?.current_period_end ? new Date(o.items.data[0].current_period_end * 1000).toISOString() : null);
    db.prepare('UPDATE companies SET stripe_customer = COALESCE(stripe_customer, ?), stripe_subscription = ?, billing_status = ?, billing_price = ?, billing_period_end = ?, billing_updated_at = ? WHERE id = ?')
      .run(o.customer || null, o.id || null, status, price, end, now(), id);
    const plan = planForPrice(price);
    if (plan && ['active', 'trialing'].includes(status)) db.prepare('UPDATE companies SET plan = ? WHERE id = ?').run(plan, id);
    return { company: id, what: `subscription ${status}${plan ? ' · ' + plan : ''}` };
  }
  return null;
}
