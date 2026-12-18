// Billing (Dec 18; server/billing.mjs). Owners only. Built switched off: until the Stripe variables are set, it says Mise is
// free while prices are set (true today), with nothing to pay and no card on file. Once on: the plan, its price from
// Stripe, Start Subscription (Stripe Checkout) or Manage Billing (Stripe's Customer Portal), and the renewal date.
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { Crumbs, Title } from '../tips/TipsPage';
import '../tips/tips.css';
import '../components/ownstory.css';
import './billing.css';

type Price = { amount: number; currency: string; interval: string | null; perStore: boolean } | null;
type Billing = { on: boolean; plan: string; status: string | null; periodEnd: string | null; subscribed: boolean; hasCustomer: boolean; stores: number; prices: Record<string, Price> | null; trialDays: number };
const PLANS = [
  { id: 'foundation', name: 'Foundation', what: ['Every page and tool in Mise', 'Your menu, specs, paths, quizzes and Team Chat', 'The Mise look'] },
  { id: 'custom-brand', name: 'Custom Brand', what: ['Everything in Foundation', 'Your own look: logo, colours and fonts, read from your website', 'A look per store'] },
];
const STATUS: Record<string, string> = { active: 'Active', trialing: 'Free trial', past_due: 'Payment due', unpaid: 'Unpaid', canceled: 'Cancelled', incomplete: 'Waiting on payment', incomplete_expired: 'Expired', paused: 'Paused' };
const money = (p: Price) => (p ? `${new Intl.NumberFormat('en-US', { style: 'currency', currency: p.currency.toUpperCase(), minimumFractionDigits: p.amount % 100 ? 2 : 0 }).format(p.amount / 100)}${p.perStore ? ' a location' : ''}${p.interval ? ' a ' + p.interval : ''}` : '');
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : '');

export function BillingPage() {
  const [sp] = useSearchParams();
  const [b, setB] = useState<Billing | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  useEffect(() => { document.title = 'Billing · Mise'; api<Billing>('/api/billing').then(setB).catch((e) => setError((e as Error).message)); }, []);
  const go = async (path: string, plan?: string) => {
    setBusy(plan || path); setError('');
    try { const r = await api<{ url: string }>(path, { method: 'POST', body: { plan } }); window.location.assign(r.url); }
    catch (e) { setError((e as Error).message); setBusy(''); }
  };
  if (error && !b) return <div className="tip admin-tip"><p className="tip-err" role="alert">{error}</p></div>;
  if (!b) return <div className="tip admin-tip"><div className="tip-loading"><div className="loader" /></div></div>;
  const current = PLANS.find((p) => p.id === b.plan) || PLANS[0];
  return (
    <div className="tip admin-tip os bl">
      <Crumbs parts={[['You'], ['Billing']]} />
      <div className="tip-titlerow"><Title>Billing</Title></div>
      {sp.get('done') && b.on && <p className="os-note bl-done" role="status"><span>Thanks. Your subscription is being set up; it shows here in a moment.</span></p>}
      {error && <p className="tip-err" role="alert">{error}</p>}
      <section className="tip-card bl-now" aria-labelledby="bl-now-h">
        <p className="tip-label">Your plan</p>
        <div className="bl-nowrow">
          <h2 id="bl-now-h">{current.name}</h2>
          <span className={'bl-pill' + (b.status && !['active', 'trialing'].includes(b.status) ? ' warn' : '')}>{!b.on ? 'Free for now' : b.status ? STATUS[b.status] || b.status : 'Not started'}</span>
        </div>
        {!b.on && <p className="tip-hint">Mise is free while we set our prices. There’s nothing to pay and no card on file. We’ll tell you before anything changes.</p>}
        {b.on && b.subscribed && b.periodEnd && <p className="tip-hint">{b.status === 'trialing' ? 'Your free trial ends' : b.status === 'canceled' ? 'Ended' : 'Renews'} {day(b.periodEnd)}.</p>}
        {b.on && b.subscribed && <div className="tip-btnrow"><button type="button" className="tip-btn" disabled={!!busy} onClick={() => void go('/api/billing/portal')}>{busy ? 'Opening…' : 'Manage Billing'}</button></div>}
        {b.on && b.subscribed && <p className="tip-hint bl-small">Change your card, see invoices or cancel. Stripe handles payments; your card never touches Mise.</p>}
      </section>
      {b.on && !b.subscribed && (
        <div className="bl-plans">
          {PLANS.map((p) => (
            <section key={p.id} className={'tip-card bl-plan' + (p.id === b.plan ? ' on' : '')} aria-labelledby={`bl-${p.id}`}>
              <h2 id={`bl-${p.id}`}>{p.name}</h2>
              <p className="bl-price">{money(b.prices?.[p.id] ?? null) || 'Price coming soon'}</p>
              {b.prices?.[p.id]?.perStore && <p className="tip-hint">{b.stores} location{b.stores === 1 ? '' : 's'} today</p>}
              <ul>{p.what.map((w) => <li key={w}>{w}</li>)}</ul>
              <button type="button" className={'tip-btn' + (p.id === b.plan ? ' primary' : '')} disabled={!!busy || !b.prices?.[p.id]} onClick={() => void go('/api/billing/checkout', p.id)}>
                {busy === p.id ? 'Opening…' : b.trialDays ? `Start ${b.trialDays}-Day Free Trial` : 'Start Subscription'}
              </button>
            </section>
          ))}
        </div>
      )}
      {b.on && !b.subscribed && <p className="tip-hint bl-small">You’ll go to Stripe to add a card. Stripe handles payments; your card never touches Mise.</p>}
    </div>
  );
}
