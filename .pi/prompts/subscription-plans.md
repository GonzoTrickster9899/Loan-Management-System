---
description: Phase 6 - subscription packages for lending businesses, with plans, entitlements, usage limits, trials, billing through a provider adapter, and the platform billing console
argument-hint: "[billing provider: paymongo|xendit|manual-only]"
---
# Phase 6: subscription packages and billing

Billing provider requested: ${1:-ask the user; if there is no answer, build the manual provider fully and leave the gateway adapter as an interface with one sandbox implementation}

## Goal

Lending businesses subscribe to a package (Starter, Growth, Business, or Enterprise) that unlocks
features and raises limits. The platform operator gets paid and can see who is on which plan. The
plan matrix, entitlement keys, and billing rules are defined in `.pi/ROADMAP.md` under
"Subscription packages". Treat that section as the specification, and propose changes to it rather
than drifting from it silently.

## Prerequisites

Phase 5 (multi-tenant) is done. Load the `secure-endpoint` skill. Money uses integer centavos
(`loan-math` skill).

## Plans as configuration

- `server/config/plans.js` defines every plan: `code`, `name`, `version`, `priceMonthlyCentavos`,
  `priceAnnualCentavos`, `trialDays`, `isPublic`, `sortOrder`, and `entitlements`, using exactly the
  keys listed in the ROADMAP.
- `npm run seed:plans` upserts the plans into a `Plan` collection by `code` and `version`.
  Existing subscriptions keep their version until they migrate.
- Enterprise and negotiated deals use per-organization `entitlementOverrides`, which only the
  platform operator can set, and every change is logged.

## Models

- **Subscription**
  - `organization` (unique while not canceled), `planCode`, `planVersion`.
  - `interval`: `monthly` or `annual`.
  - `status`: `trialing`, `active`, `past_due`, `canceled`, or `paused`.
  - `trialEndsAt`, `currentPeriodStart`, `currentPeriodEnd`, `cancelAtPeriodEnd`.
  - `pendingPlanCode` (a downgrade scheduled for the end of the period).
  - `provider`, `providerCustomerId`, `providerSubscriptionId`.
- **Invoice**
  - `organization`, `number` (global counter, format `LV-YYYY-000001`), `lines[]`,
    `subtotalCentavos`, `taxCentavos`, `totalCentavos`.
  - `status`: `draft`, `open`, `paid`, `void`, or `uncollectible`.
  - `dueDate`, `paidAt`, `paymentMethod`, `paymentReference`, `providerInvoiceId`.
- **WebhookEvent**: `provider`, `eventId` (unique), `type`, `receivedAt`, `processedAt`, `error`,
  and the payload with secrets removed.

## Entitlement and usage services

- `getEntitlements(orgId)` merges the plan's entitlements with the overrides. Cache it for 60
  seconds, and invalidate it on any subscription change.
- `getUsage(orgId)` computes:
  - `staffUsers`: active memberships with a role other than customer or investor;
  - `activeLoans`: loans whose status is submitted, under_review, approved, disbursed, or active;
  - `borrowers`: active customer profiles;
  - `storageBytes`: from phase 4;
  - `loanProducts`;
  - `smsThisMonth`: from phase 10, counted per calendar month in Asia/Manila.
- Middleware `requireFeature('features.funds')` and a helper
  `assertWithinLimit(orgId, 'limits.activeLoans')`.
- Errors:
  - A limit returns 402 with `{ code: 'PLAN_LIMIT_REACHED', limit, used, key, upgradeOptions }`.
  - A missing feature returns 403 with `{ code: 'FEATURE_NOT_IN_PLAN', feature, availableIn }`.
- Code checks entitlement keys and never compares plan names.

### Where limits apply

- Inviting staff or activating a membership.
- Creating a customer profile.
- Submitting a loan application, and approving it. Drafts do not count.
- Requesting an upload URL (storage).
- Creating a loan product.
- Sending SMS (phase 10).
- XLSX and PDF exports (phase 11).
- Online collections (phase 12).
- Extra capital accounts, funds, and period close (phase 9).
- Maker-checker settings.

### Never blocked by billing (ROADMAP billing rules)

Logging in, viewing data, posting repayments, CSV export of the tenant's own data, and paying
invoices. Write a test for each item on this list.

## Lifecycle

Run these with BullMQ jobs if Redis is available, otherwise with a scheduled endpoint protected by
a secret (for Vercel Cron). Each job is idempotent, and safe to run twice in one day.

- Signup creates a Growth trial for 14 days.
- Trial reminders go out 3 days and 1 day before the end. When the trial ends without payment, the
  organization moves to Starter. Existing records stay readable and collectible.
- Renewal: for manual billing, an open invoice is created 7 days before `currentPeriodEnd`. For a
  gateway, follow the provider's renewal events.
- Past due: banner and email reminders for a 7-day grace period. After that, block creating loans
  and borrowers until payment.
- Upgrade: applies immediately. Charge the prorated difference for the rest of the period:
  `(newPrice - oldPrice) * remainingDays / periodDays`, rounded half up to the centavo. Document
  this rule in code and in the README.
- Downgrade: scheduled for the end of the period. Records above the new limits are kept and stay
  readable.
- Cancel: at the end of the period. Data is kept and stays exportable. Closing an account and
  deleting data are a separate, later flow.

## Billing providers

- Interface `server/services/billing/provider.js`: `createCustomer`, `createCheckout(invoice)`
  (returns a URL), `parseWebhook(rawBody, headers)` (verifies the signature and returns a normalized
  event), and `cancel`.
- `manual` provider: the invoice shows bank transfer or deposit instructions, read from platform
  settings. The tenant submits a payment reference. The platform operator confirms the payment in
  the console, which marks the invoice paid and extends the period.
- Gateway provider (PayMongo or Xendit): before writing code, read the provider's current API
  documentation for checkout or payment links, webhook signature verification, and test mode. Do
  not rely on memory. Mount the webhook route with `express.raw()` before the JSON parser, verify
  the signature, reject events older than 5 minutes, and make processing idempotent on the event
  id. Only a verified webhook, or a server-side status check, may mark an invoice paid. A redirect
  back to a success URL proves nothing.
- Taxes: the setting `PLATFORM_VAT_RATE` (default 0) and the invoice numbering are configurable.
  Add this note to the README: "Confirm VAT registration and BIR invoicing requirements with an
  accountant before charging customers."

## API

| Method | Path | Who |
|--------|------|-----|
| GET | `/api/billing/plans` | Public (used by the pricing page) |
| GET | `/api/billing/subscription` | Organization owner or admin: plan, status, entitlements, usage |
| POST | `/api/billing/checkout` | Owner: `{ planCode, interval }`, returns a checkout URL or manual instructions with the invoice |
| POST | `/api/billing/cancel` and `/api/billing/resume` | Owner |
| GET | `/api/billing/invoices` and `/api/billing/invoices/:id` | Owner or admin |
| POST | `/api/billing/invoices/:id/payment-reference` | Owner (manual payments) |
| POST | `/api/webhooks/billing/:provider` | Provider (signature verified) |
| GET, PATCH | `/api/platform/subscriptions` | Platform admin |
| POST | `/api/platform/invoices/:id/mark-paid` | Platform admin: `{ method, reference, paidAt }` |
| PUT | `/api/platform/organizations/:id/entitlement-overrides` | Platform admin |

Write audit entries BILLING_PLAN_CHANGED, BILLING_INVOICE_PAID, BILLING_OVERRIDE_SET, and
BILLING_CANCELED.

## UI

All copy is plain, with no emoji and no countdown pressure.

- **Settings > Billing** (owner):
  - A current-plan card with status.
  - Usage meters with numbers, for example "412 of 500 active loans".
  - A plan comparison table generated from the same plan config.
  - Upgrade and downgrade buttons that explain what happens and when.
  - The invoice list, with an HTML print view now and PDF in phase 11.
  - Payment instructions for manual billing.
- **Public pricing page** `/pricing`, generated from the same config.
- **Banners**: trial ending, and past due. Dismissible for the session, and shown again the next
  day.
- **Upgrade dialog**: an axios interceptor opens it on `PLAN_LIMIT_REACHED` and
  `FEATURE_NOT_IN_PLAN`. It names the feature or limit and the plans that include it. Add a
  `<FeatureGate feature="...">` component and a `useEntitlements()` hook.
- **Platform console**: subscriptions list with filters, invoice confirmation, and overrides.

## Tests

- An entitlement matrix test: every plan against every feature key, plus the limit values, taken
  from the config.
- Each enforcement point blocks at the limit and allows below it.
- The never-blocked list works while past due and while suspended for billing.
- Webhooks: a bad signature is rejected, a replayed event is ignored, an old event is rejected,
  and a valid event marks the invoice paid exactly once.
- Trial expiry, downgrade at the end of the period, upgrade proration (golden values), and
  idempotent jobs.
- Tenant isolation on every billing route.

## When you finish

Follow the Definition of Done in AGENTS.md, update row 6 of `.pi/ROADMAP.md`, and update the
ROADMAP plan table if the user approved any change to it.
