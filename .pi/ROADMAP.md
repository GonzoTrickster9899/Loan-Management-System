# LoanVault roadmap

This is the source of truth for phase order, subscription packages, and technology choices.
Every pi prompt in `.pi/prompts/` reads this file and updates the status checklist when done.

## Status checklist

Run the prompts in this order. Each one assumes the earlier ones are done. After each phase,
run `/verify-phase <name>`.

| # | Phase | Prompt | Status |
|---|-------|--------|--------|
| 0 | Quality gates: tests, lint, CI, local infra | `/setup-quality-gates` | Done (2026-12-30, `feature/quality-gates`, commit 159ce7a, PR #2 into `production-v1.1.1`, not merged). Verified 2026-12-30 with `/verify-phase setup-quality-gates`: Ready with follow-ups. See the phase 0 notes below. |
| 1 | Security fixes (SEC-01 to SEC-16) | `/fix-security` | Not started |
| 2 | Functional bug fixes (BUG-01 to BUG-30) | `/fix-bugs` | Not started |
| 3 | Remove emoji and add the emoji guard | `/remove-emoji` | Not started |
| 4 | KYC document storage on object storage | `/document-storage` | Not started |
| 5 | Multi-tenant organizations and permissions | `/multi-tenant` | Not started |
| 6 | Subscription packages, entitlements, billing | `/subscription-plans` | Not started |
| 7 | Loan products, interest methods, schedules | `/loan-products` | Not started |
| 8 | Repayments, penalties, collections | `/repayments` | Not started |
| 9 | Capital ledger: funds, cash accounts, income | `/capital-ledger` | Not started |
| 10 | Notifications: email, SMS, in-app, jobs | `/notifications` | Not started |
| 11 | Reports and exports | `/reports` | Not started |
| 12 | Online collections (GCash, Maya, banks) | `/online-collections` | Not started |

Status values: Not started, In progress, Done (with date and branch), Blocked (with reason).

### Phase 0 notes

- Tests: `npm test` runs 95 server tests and 13 client tests. 29 server tests for known bugs are
  skipped and named with their id: SEC-01, SEC-02, SEC-04, SEC-05, BUG-02, BUG-04. Each fails
  today; the phase that fixes an item removes its `.skip`.
- BUG-01 was already fixed on the base branch. Phase 0 also covered part of BUG-30: the database
  connection is shared per process and API requests get 503 while MongoDB is unreachable, and
  `.env.example` defaults to development.
- MinIO no longer publishes images, so `docker-compose.yml` uses Chainguard's build of MinIO.
- Lint baseline: `npm run lint` reports 132 errors and 9 warnings, all in code that predates
  phase 0. CI reports them without failing until they are fixed. Then remove
  `continue-on-error` from the Lint step in `.github/workflows/ci.yml`.

| Count | Severity | Rule |
|------:|----------|------|
| 76 | error | `jsx-a11y/label-has-associated-control` |
| 34 | error | `no-unused-vars` |
| 9 | error | `react/no-unescaped-entities` |
| 6 | error | `jsx-a11y/click-events-have-key-events` |
| 6 | error | `jsx-a11y/no-static-element-interactions` |
| 1 | error | `jsx-a11y/no-autofocus` |
| 9 | warning | `react-hooks/exhaustive-deps` |

Most are in `client/src/pages/CustomerDetail.jsx` (28) and `CustomerForm.jsx` (28). One
`no-unused-vars` error is SEC-01 itself: `authController.js` reads `tempToken` in `verify2FA`
and never checks it.

## Product direction

LoanVault becomes a subscription product for lending businesses in the Philippines: SEC-registered
lending and financing companies, cooperatives, microfinance groups, and small private lenders.
Each subscriber (an organization, or tenant) uses LoanVault to:

- Record the capital it puts into lending: owner capital, investor money, bank and e-wallet balances.
- Onboard borrowers with KYC.
- Define its loan products, then approve, disburse, and collect loans.
- See at any time how much capital is deployed, how much cash is available, what has been
  earned, and what is overdue.

### Personas

| Persona | Where they work | Notes |
|---------|-----------------|-------|
| Platform operator | Platform console | Runs the SaaS: plans, tenants, billing, support. Role `platform_admin`. |
| Tenant owner | Tenant app | Signs up the business, owns billing, invites staff. |
| Tenant admin | Tenant app | Settings, products, users. |
| Loan officer | Tenant app | Onboards borrowers, KYC, processes applications. |
| Approver (manager) | Tenant app | Approves or rejects loans, within approval limits. |
| Collector | Tenant app (mobile-friendly) | Daily due list, records field collections, end-of-day remittance. |
| Cashier / accountant | Tenant app | Disbursements, cash accounts, reconciliation, ledger. |
| Investor (read-only) | Investor portal | Sees their fund's deployed capital and income. Business plan. |
| Borrower | Borrower portal | Applies, uploads KYC, sees schedule and payments, pays online. |

## Subscription packages

Prices are starting suggestions in PHP. Validate them against competitor pricing and customer
interviews before launch. Annual billing is priced at 10 months.

| Feature or limit | Starter | Growth | Business | Enterprise |
|------------------|---------|--------|----------|------------|
| Monthly price | Free | 1,499 | 3,999 | Custom (from 9,999) |
| Annual price | Free | 14,990 | 39,990 | Custom |
| Free trial | n/a | 14 days | 14 days | Pilot by agreement |
| Staff users | 2 | 5 | 15 | Unlimited |
| Active loans | 30 | 500 | 3,000 | Unlimited |
| Borrowers | 100 | 2,000 | 10,000 | Unlimited |
| Document storage | 1 GB | 10 GB | 50 GB | Custom |
| Loan products | 2 | 10 | Unlimited | Unlimited |
| Interest methods | Diminishing, flat | All | All | All |
| Repayment frequencies | Monthly | Daily, weekly, semi-monthly, monthly | All | All |
| Fees and penalties | No | Yes | Yes | Yes |
| Borrower KYC and documents | Yes | Yes | Yes | Yes |
| Capital ledger | 1 cash account, owner capital | Multiple cash, bank, and e-wallet accounts | Plus funds, investor capital, investor portal, period close | Plus custom chart of accounts |
| Approval workflow | Single step | Single step | Maker-checker and approval limits per role | Custom |
| Branches | 1 | 1 | Up to 5 | Unlimited |
| Email notifications | Yes | Yes | Yes | Yes |
| SMS reminders per month | 0 | 300 | 1,500 | Custom |
| Reports | Dashboard, CSV export | Plus aging, PAR, XLSX export | Plus PDF statements, income statement, officer performance | Plus scheduled reports |
| Online collections (GCash, Maya, cards, banks) | No | No | Yes | Yes |
| Branding | LoanVault branding | Logo | Logo and sender name | White label, custom domain |
| API and webhooks | No | No | Read API | Full API and webhooks |
| Audit log retention | 30 days | 1 year | 3 years | Custom |
| SSO | No | No | No | Yes |
| Support | Email (best effort) | Email | Priority email | Dedicated contact, SLA |

### Entitlement keys

Code reads these keys through the entitlement service. It never checks a plan name.

```
limits.staffUsers          limits.activeLoans       limits.borrowers
limits.storageBytes        limits.loanProducts      limits.branches
limits.smsPerMonth         audit.retentionDays
features.interestMethods   (array: diminishing, flat, interest_only)
features.frequencies       (array: daily, weekly, semi_monthly, monthly)
features.feesPenalties     features.capitalAccountsMulti   features.funds
features.investorPortal    features.periodClose            features.makerChecker
features.reportsAdvanced   features.exportXlsx             features.exportPdf
features.onlineCollections features.branding               features.customDomain
features.apiRead           features.apiWrite               features.webhooks
features.sso
```

### Billing rules

- Billing problems never block recording repayments, viewing data, or exporting the tenant's own data.
- Past due: a banner and emails for a 7-day grace period. After that, block creating new loans
  and borrowers until payment.
- A downgrade or an expired trial applies the lower limits to new records only. Existing records
  above the limit stay readable and collectible. Nothing is ever deleted.
- Upgrades apply immediately. Downgrades apply at the end of the period.
- Support manual payment (bank transfer or deposit) that the platform operator confirms, because
  many small lenders will not pay by card.

## Suggested tech stack and integrations

The current stack stays: MongoDB, Express, React, Node, Vite, Tailwind, DaisyUI. These additions
support the roadmap. The Phase column says when each one is introduced.

| Area | Add | Why | Phase |
|------|-----|-----|-------|
| Testing (server) | Vitest, Supertest, mongodb-memory-server (replica set mode) | Regression tests for auth, workflows, and money. Transactions need a replica set. | 0 |
| Testing (client) | Vitest, React Testing Library, MSW | Component and page tests without a live API. | 0 |
| End-to-end | Playwright | Smoke tests per role (login, apply, approve, disburse, pay). | 0 |
| Lint and format | ESLint flat config (react, react-hooks, jsx-a11y), Prettier | Consistent code and catches hook mistakes. | 0 |
| CI | GitHub Actions | Lint, test, build, and emoji check on every push and PR. | 0 |
| Local infra | Docker Compose: MongoDB (single-node replica set), Redis, MinIO, Mailpit | Transactions, queues, object storage, and email capture on one machine. | 0 |
| Config | envalid or zod | Fail fast on missing or weak secrets at startup. | 0 |
| Logging | pino, pino-http (redact tokens and PII) | Structured logs instead of console and morgan. | 0 |
| Error tracking | Sentry (server and client) | Production error visibility. | 0 or 5 |
| Validation | zod schemas shared by client and server (keep express-validator until migrated) | One definition of the rules for forms and the API. | 5 onward |
| Client data | TanStack Query | Caching, request cancellation, and no stale-response races in lists. | 2 onward |
| Forms | React Hook Form with the zod resolver | Multi-step forms (customer, loan, product). | 7 |
| Tables | TanStack Table | Sorting, filtering, and column control for large lists. | 8 |
| Charts | Recharts (already a dependency, not yet used) | Dashboards and reports. | 11 |
| Money | decimal.js and integer centavos | Exact interest and allocation math. | 7 |
| Dates | date-fns and date-fns-tz (Asia/Manila) | Due dates, day boundaries, holidays. | 7 |
| Jobs | BullMQ on Redis, with the worker on a persistent host; on Vercel, cron-triggered endpoints that enqueue the work | Reminders, penalty accrual, trial expiry, invoices, exports. Serverless functions cannot run long-lived workers. | 6 to 10 |
| Rate limiting | rate-limit-redis store (Upstash for serverless) | Limits that hold across instances. The in-memory store does not work on Vercel (SEC-13). | 1 |
| File storage | S3-compatible storage (AWS S3, Cloudflare R2, or DigitalOcean Spaces; MinIO locally) with direct-to-storage presigned uploads, plus file-type | Removes base64 documents from MongoDB (BUG-08). Direct uploads avoid Vercel's 4.5 MB request body limit (BUG-29). Private buckets and signed URLs. | 4 |
| Malware scan (optional) | ClamAV container | Scans uploaded KYC files. | 4 |
| Field encryption | MongoDB Queryable Encryption, or app-level libsodium for selected PII and gateway keys | Data Privacy Act safeguards for IDs and stored credentials. | 5 or 12 |
| Payments, PH | PayMongo or Xendit (GCash, Maya, cards, online banking, over-the-counter) | Subscription billing and borrower online repayments. Pick one provider first behind an adapter. | 6, 12 |
| SMS, PH | Semaphore (Twilio as fallback) | Due-date reminders with per-plan credits. | 10 |
| Email | Resend, Postmark, Amazon SES, or Brevo behind the existing sendEmail | Deliverability, bounce and complaint webhooks. | 10 |
| PDF and Excel | pdfmake (no headless browser needed), exceljs | Statements, receipts, disclosures, XLSX exports. | 11 |
| Product analytics | PostHog | Funnels for signup, activation, and upgrades. | 6 |
| Enterprise SSO | WorkOS or Auth0 | SAML/OIDC for the Enterprise plan. | Later |
| eKYC (optional) | PhilSys QR verification; Sumsub, Veriff, or Onfido | Faster and more reliable ID verification. | Later |
| Credit bureau | Credit Information Corporation submission through an accredited special accessing entity | Required reporting and credit checks for covered lenders. | Later |
| E-signature | Built-in click-wrap acceptance with audit trail; Dropbox Sign or DocuSign for Enterprise | Loan agreement and disclosure acceptance. | 7, later |
| Hosting | Today: client on Netlify, API on Vercel serverless (`origin/production-v1.1.1`). Keep the API first-party to the client, through a Netlify proxy rewrite or a shared custom domain (BUG-28). Run workers on Render, Railway, or Fly.io, or move the API there too. MongoDB Atlas (replica set, backups); managed Redis (Upstash or Redis Cloud). | Cookie auth needs a first-party API. Background work needs a persistent process. | 1, then 6 |

## Compliance pointers (verify with counsel)

These are reminders, not legal advice. Confirm the current rules before launch.

- Lending Company Regulation Act (RA 9474) and the Financing Company Act (RA 8556, as amended):
  tenants must be SEC-registered. Store each tenant's SEC registration and certificate of
  authority numbers and show them on disclosures.
- Truth in Lending Act (RA 3765): give a disclosure statement before the loan is consummated
  (finance charges, EIR, net proceeds, schedule). Record that the borrower accepted it.
- SEC and BSP ceilings on interest, fees, and penalties for small-value, short-term loans
  (for example SEC MC No. 3 s. 2022 and BSP Circular No. 1133 s. 2021): make the caps configurable.
- SEC MC No. 18 s. 2019 (unfair debt collection practices): no threats, no shaming, no contacting
  people other than the borrower and listed co-makers, and respect contact hours. This applies to
  every reminder and collection message.
- Data Privacy Act (RA 10173) and NPC rules: consent, privacy notice, a retention policy for KYC
  documents, breach procedures, and a data processing agreement between LoanVault (processor)
  and each tenant (controller).
- Credit Information System Act (RA 9510): CIC data submission for covered entities.
- BIR: official receipt or invoice requirements for collections and for LoanVault's own
  subscription invoices (including VAT handling).
- AMLA: check whether tenants are covered persons and which customer due diligence and
  reporting duties apply.

## Backlog (no prompt yet)

- Branch management and per-branch reporting.
- Collector PWA with offline capture and sync.
- Loan restructuring, refinancing, and top-up loans.
- Co-makers and collateral registry.
- Public REST API with API keys, and outgoing webhooks.
- Accounting export (Xero, QuickBooks) and BIR-friendly books.
- Filipino (Tagalog) translation with react-i18next.
- Tenant data export and account closure self-service.
- Gradual TypeScript migration, starting with money and ledger services.
