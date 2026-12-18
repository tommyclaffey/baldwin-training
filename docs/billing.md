# Billing with Stripe (built Dec 18, switched off)

Mise is free until prices are set. Billing is built and stays off until these four Railway variables exist. Nothing charges,
nothing locks, and owners see "Free for now" on Admin → Billing.

## Tommy's steps (about 30 minutes, once prices are decided)

1. **Stripe account** at stripe.com, in 12 Tribes Media LLC's name (the business that runs Mise). Turn on the Customer
   Portal: Settings → Billing → Customer portal → Activate (let customers update cards, see invoices and cancel).
2. **Two products**, each with one monthly (or yearly) recurring price: *Foundation* and *Custom Brand*. Copy each Price id
   (`price_…`).
3. **Webhook**: Developers → Webhooks → Add endpoint `https://www.miseacademy.app/api/stripe/webhook`, events
   `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`,
   `customer.subscription.deleted`. Copy its Signing secret (`whsec_…`).
4. **Railway variables** (project baldwin-training, service web):
   - `STRIPE_SECRET_KEY` = the secret key (`sk_live_…`; `sk_test_…` to try it first)
   - `STRIPE_WEBHOOK_SECRET` = the signing secret
   - `STRIPE_PRICE_FOUNDATION`, `STRIPE_PRICE_CUSTOM_BRAND` = the two Price ids
   - optional `STRIPE_PER_STORE=1` (price is per location: quantity = the company's stores), `STRIPE_TRIAL_DAYS=14`
5. Before the first real charge: refund and renewal terms on the Terms page (a draft is in the vault launch notes).

## What it does

- Admin → Billing (owners only, never demos or a support view): the plan, its price from Stripe, **Start Subscription**
  (Stripe Checkout; the card goes to Stripe, never to Mise) or **Manage Billing** (Stripe's Customer Portal), and the
  renewal date.
- Webhooks (signature checked) keep `companies.billing_status`, `billing_period_end`, `stripe_customer`,
  `stripe_subscription` and, while a subscription is active or trialing, `companies.plan` (Custom Brand turns on the
  company's own look).
- Not decided yet, so not built: what happens when a payment fails or a subscription ends (lock, read-only, or nothing).
  Today nothing changes; the status just shows.

Code: `server/billing.mjs`, `src/admin/BillingPage.tsx`, tests `test/billing.test.mjs` (a fake Stripe).
