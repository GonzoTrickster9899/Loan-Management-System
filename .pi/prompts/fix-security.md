---
description: Phase 1 - fix security findings SEC-01 to SEC-16 from the code review, each with a regression test
argument-hint: "[SEC ids to limit scope, for example SEC-01 SEC-06]"
---
# Phase 1: security fixes

Scope requested: ${@:-all items below, in the order listed}

These findings come from a full review on 2026-11-25. Line numbers refer to branch
`development-1.1.0` (commit b6c4adb). `origin/development-v1.1.1` has the same server code.
`origin/production-v1.1.1` adds Vercel deployment changes. Confirm with the user which branch this
work is based on, then re-locate each line if the code moved.

Rules for this phase:

- Load the `secure-endpoint` skill before you start.
- For each item: first write a test that fails, then fix the code, then show the test passing.
  If the phase 0 harness is missing, stop and say that `/setup-quality-gates` comes first.
- If an item is already fixed, say so with evidence and move on.
- Keep each item a separate, reviewable change. List the files changed per item in your summary.
- Do not start on BUG-xx items unless an item below names one as part of its fix.

## Critical

### SEC-01 The 2FA step is not bound to the password step
- Problem: `login` (server/controllers/authController.js:154-167) stores `user.twoFactorTempToken`,
  but the User schema has no such field, so Mongoose strict mode drops it. `verify2FA` (215-245)
  never checks a temp token. It trusts the `userId` from the request body. The login response
  exposes `userId`. `/verify-2fa` has only the general rate limit (server/server.js:32-37) and
  no attempt counter.
- Impact: anyone who knows a 2FA user's id can skip the password and brute-force the 6-digit
  code. With `window: 2`, five codes are valid at any moment.
- Fix: add `twoFactorChallenge { tokenHash, expiresAt, attempts }` (select: false) to User. A login
  that requires 2FA creates a random 32-byte challenge, stores its SHA-256 hash with a 5-minute
  expiry, and returns `{ requires2FA: true, tempToken }` with no user id. `verify-2fa` finds the
  user by the hashed temp token (never by user id) and rejects expired challenges. Each failure
  increments `attempts` and counts toward the account lockout. After 5 failures the challenge is
  cleared and the user must log in again. Success clears the challenge. Use `window: 1`. Add a
  strict limiter on `/verify-2fa`. Update `AuthContext.verify2FA` and `Login.jsx` so they no
  longer send `userId`.
- Tests: missing, wrong, or expired temp token returns 401. The sixth attempt fails even with a
  correct code. The login response contains no `userId`. Success sets the auth cookies.

### SEC-02 KYC documents can be read, added, or deleted by any logged-in user
- Problem: server/routes/customerRoutes.js:32-34 apply no role check, and `uploadDocument` (200),
  `getDocumentFile` (252), and `deleteDocument` (280) in customerController.js never check that
  the caller owns the profile.
- Impact: any borrower can download another borrower's government ID and income documents, upload
  files into their profile, or delete their pending documents. This exposes personal data covered
  by the Data Privacy Act.
- Fix: add one loader, for example `loadCustomerForCaller(req, id)` in `server/services/access.js`.
  It returns the customer for staff, or for the borrower whose `customer.user` matches, and 404
  for anyone else. Use it in every customer-scoped handler. Borrowers may delete only their own
  pending documents, and only while KYC is not `pending_review` or `verified`. Record staff
  document views in the audit log (see SEC-15).
- Tests: borrower B gets 404 on get, upload, and delete for borrower A's documents. Staff can view.
  The view is logged.

### SEC-05 Mass assignment lets borrowers approve their own loans and verify their own KYC
- Problem: `createLoan` spreads `req.body` (loanController.js:8-10), so a borrower can create a
  loan that is already `approved` or `disbursed`, or that has `approvedBy`, `loanOfficer`,
  `interestRate`, `loanNumber`, or `monthlyPayment` set. `createCustomer` spreads `req.body`
  (customerController.js:9-12), so a borrower can set `kyc.status: 'verified'`, a `riskProfile`,
  `documents` with status `verified`, or `customerId`. The `updateCustomer` allowlist (130-135)
  lets borrowers change `isActive`, `notes`, and `tags`, and lets them edit identity fields after
  KYC was verified.
- Fix: define per-role allowlists. The server sets `status: 'draft'`, `statusHistory`,
  `borrower`, `createdBy`, and the counters itself. Borrowers may set personal, address, and
  employment fields only. Staff may also set `notes`, `tags`, `isActive`, and `user`; validate
  that `user` exists, has role customer, and is not already linked. After KYC is verified, lock
  the identity fields (names, birth date, gender, nationality) for borrowers. If staff change
  them, KYC returns to `pending_review` and the change is logged. Enforce one profile per user
  with a unique partial index on `Customer.user`. First, write a check that reports existing
  duplicates.
- Tests: a forbidden field such as `status`, `kyc.status`, `riskProfile`, or `interestRate` is
  ignored or rejected (choose one behavior and test it). A second profile for the same user is
  rejected.

### SEC-06 Stored XSS in the KYC document viewer
- Problem: client/src/pages/CustomerDetail.jsx:145-161 opens `about:blank`, which shares the app's
  origin, and writes `doc.originalName` and `doc.fileData` into it with `document.write`. The server
  stores `originalName`, `mimeType`, and `fileData` exactly as sent and trusts the client's
  `fileSize` (customerController.js:206-233). A borrower can upload a "document" whose name
  contains markup. When an officer clicks View, the script runs with the officer's session and
  can read the access token from localStorage (SEC-07).
- Fix on the server: sanitize `originalName` (strip any path, allow safe characters only, at most
  255 characters). Decode the data, detect the real type from its magic bytes with `file-type`,
  and require it to match both the declared type and the allowlist (PDF, JPEG, PNG). Compute the
  size from the decoded bytes. Add a download endpoint that returns the binary with the
  validated `Content-Type`, `Content-Disposition: inline` with a sanitized filename, and
  `X-Content-Type-Options: nosniff`.
- Fix on the client: never use `document.write`. Fetch the file as a Blob, then show images in an
  in-app modal with an `<img>` element, and open PDFs from an object URL in a new tab with
  `noopener`. Search the client for `document.write`, `innerHTML`, and `dangerouslySetInnerHTML`.
  Remove each use or justify it in your summary. Phase 4 later moves files to object storage;
  keep the viewer component compatible with that.
- Tests: the server rejects HTML disguised as a PNG. A filename containing markup is sanitized.
  A component test confirms the viewer never calls `document.write`.

### SEC-07 Access token kept in localStorage
- Problem: client/src/utils/api.js:16-19 and client/src/context/AuthContext.jsx:54, 63, 100 store
  the access token in localStorage and send it as a Bearer header, although the server already
  sets it as an httpOnly cookie (server/utils/tokenUtils.js:43-48). Any XSS can steal it.
- Dependency: on the production branch the client is served from Netlify and the API from Vercel,
  which are different sites. With `sameSite: 'strict'` cookies, the browser does not send the auth
  cookies to the API, so production depends on the localStorage token. Fix BUG-28 (first-party API
  through a proxy rewrite or a shared custom domain) in the same change. Otherwise cookie-only auth
  breaks production.
- Fix: browsers use cookie-only auth. Remove the localStorage token handling. Keep at most a
  non-sensitive user hint and always re-validate with `/auth/me`. Stop returning `accessToken` in
  JSON responses to the browser. Because cookies are sent automatically, add CSRF protection to
  POST, PUT, PATCH, and DELETE: a double-submit token, meaning a readable `csrfToken` cookie plus an
  `X-CSRF-Token` header checked by middleware. Add that header to the CORS `allowedHeaders`. Keep
  Bearer support in `protect` for future API clients, but document it.
- Tests: a state-changing request without a valid CSRF header gets 403. Login no longer returns the
  token in the body. A client test confirms nothing is written to localStorage.

## High

### SEC-03 Other customer endpoints lack ownership checks
- Problem: `submitKYC` (customerController.js:336) and `getCustomerLoanHistory` (436) do not check
  ownership, and their routes (customerRoutes.js:28, 49) allow every role.
- Fix: use the SEC-02 loader. Tests: borrower B gets 404 for borrower A.

### SEC-04 Loan endpoints lack ownership checks and allow edits after approval
- Problem: `updateLoan` (loanController.js:110), `submitLoan` (143), `addNote` (276), and
  `deleteLoan` (290) never check the borrower when the caller is a customer. `updateLoan` lets
  borrowers change `interestRate` (121). Staff can change amount, term, and rate on approved or
  disbursed loans, because the guard at 117 applies only to customers. Admins can delete disbursed
  loans, destroying financial history, and no audit entry is written. Internal staff notes are
  returned to borrowers by `getLoan` (95).
- Fix: add a `loadLoanForCaller` loader (404 outside scope).
  - Borrowers edit only `loanType`, `amount`, `termMonths`, `purpose`, and `employmentInfo`, and
    only while the loan is a draft.
  - Staff edit terms only while the loan is `draft`, `submitted`, or `under_review`. Nobody edits a
    loan after approval; a later phase adds restructuring.
  - Only drafts can be deleted, and deletion is logged. For later statuses, return 400 and point
    to rejection.
  - Add `visibility: 'internal' | 'borrower'` to notes. Borrowers see and create borrower-visible
    notes only.
- Tests: cross-borrower 404s, the edit matrix by role and status, the delete rules, and note
  visibility.

### SEC-08 Logout does not revoke the refresh token
- Problem: the refresh cookie is scoped to the path `/api/auth/refresh` (tokenUtils.js:55), so the
  browser never sends it to `/api/auth/logout`. `logout` (authController.js:339-358) finds no token,
  revokes nothing, and writes no LOGOUT entry. The token stays valid for 7 days.
- Fix: scope the refresh cookie to `/api/auth` and update `clearTokenCookies` to match. Logout
  revokes the presented token and must work when the access token has expired, so identify the
  user from the refresh token instead of requiring `protect`. Add `POST /auth/logout-all`. List
  active sessions (user agent, IP, created) on the Security page with a revoke action for each.
- Tests: after logout, the old refresh token returns 401. Logout-all revokes every session.

### SEC-10 Weak spots in the auth endpoints
- Problems:
  - `/verify-2fa`, `/resend-verification`, `/forgot-password`, `/reset-password/:token`, and
    `/refresh` have no strict rate limit (server.js:45-46 covers only login and register), and
    most have no validation.
  - `resendVerification` (authController.js:571-593) puts the unvalidated `req.body.email` into a
    query (an object can be injected), and its "Email is already verified" reply reveals whether
    an account exists.
  - `/change-password` (authRoutes.js:27) has no validation, so the password rules can be
    bypassed, and it accepts the current password as the new one.
  - `enable2FA` (488-512) replaces the secret and backup codes even when 2FA is already on, with no
    re-authentication. An abandoned setup then locks the user out.
  - `disable2FA` (548-568) needs only the password.
- Fix: per-route limiters keyed by IP and by account. Add validation chains. Return uniform
  responses that do not reveal whether an account exists. `change-password` uses the
  reset-password rules, requires `currentPassword`, and rejects reuse of the current password.
  Keep a new secret in `twoFactorPendingSecret` until it is confirmed, and refuse `enable2FA` while
  2FA is on. Disabling 2FA requires the password plus a current code or a backup code.
- Tests: one test per rule.

### SEC-14 The loan workflow has no separation of duties
- Problem: one admin account can create, review, approve, and disburse the same loan.
  `approveLoan` (loanController.js:195-219) does not check that the borrower's KYC is verified.
  Rejection needs no reason; a default text is used. `processLoan` accepts any interest rate.
  `disburseLoan` checks nothing but the status.
- Fix: add a workflow service with an explicit allowed-transition map. Approval requires:
  - a customer profile for the borrower with `kyc.status: 'verified'`;
  - an interest rate that has been set (0 is valid) and is within a configured cap;
  - when the setting `requireDifferentApprover` is on (default on), an approver who is neither
    the officer who processed the loan nor the person who created it.

  Rejection requires a reason of at least 10 characters. Disbursement requires an approved loan and
  records the method and reference. Phase 9 adds ledger entries.
- Tests: approval is blocked without verified KYC, blocked for the same person when the setting is
  on, and allowed for a different approver.

## Medium

### SEC-09 Refresh rotation logs out users who have several tabs open
- Problem: when two tabs' access tokens expire together, both call `/auth/refresh` with the same
  cookie. The first call rotates the token. The second presents the old token, which is treated as
  reuse, and every session is revoked (authController.js:310-316). Each tab keeps its own
  `isRefreshing` flag (api.js:26).
- Fix: on the client, run one refresh across tabs with `navigator.locks.request('lv-refresh', ...)`.
  After getting the lock, retry the original request first, because cookies are shared and
  another tab may already have refreshed. On the server, keep the previous token hash for 30
  seconds after rotation. Reuse inside that window returns 401 with code `TOKEN_ROTATED` and
  revokes nothing. Reuse after the window still revokes all sessions.
- Tests: the server reuse-window behavior, and an interceptor test where two concurrent 401s cause
  a single refresh.

### SEC-11 HTML injection in emails
- Problem: server/utils/emailTemplates.js inserts names and URLs without escaping (for example
  line 40).
- Fix: add an `escapeHtml` helper and apply it to every interpolated value. Check that each URL
  starts with `CLIENT_URL`. Give every email a text version (also BUG-17).
- Tests: template output escapes `<`, `>`, `"`, and `&`.

### SEC-12 Query injection, ReDoS, and unbounded queries
- Problem: search strings go into `$regex` unescaped (userController.js:20-26, loanController.js:55-60,
  customerController.js:56-64). `sortBy` accepts any field (userController.js:38,
  loanController.js:63, customerController.js:72), including password hashes on the user list.
  `limit` is unbounded. Query-string filters are passed through as given, so `status[$ne]=draft`
  becomes an operator (loanController.js:53-54, customerController.js:66-67,
  userController.js:217-218).
- Fix: add a shared `parseListQuery(query, { sortable, filters })` helper. It escapes regex and
  limits it to 100 characters, checks sort fields against an allowlist, caps `limit` at 100, and
  coerces filters to strings validated against enums. Add `express-mongo-sanitize` or an equivalent
  middleware that strips `$` and `.` keys from body, query, and params.
- Tests: an operator injection is ignored, a sort on `password` is rejected, and `limit=100000`
  is capped.

### SEC-13 Server hardening
- Problems:
  - Body limit of 50 MB (server.js:49-50).
  - `trust proxy` is not set, so behind a proxy every client shares one rate-limit bucket and the
    logs record the proxy IP.
  - The rate limiters use the in-memory store, which does not work across serverless instances
    (production runs on Vercel).
  - `COOKIE_SECURE` and `COOKIE_DOMAIN` are documented in .env.example but ignored
    (tokenUtils.js:40-57).
  - The access cookie `maxAge` is fixed at 15 minutes whatever `JWT_EXPIRE` says, and the 7-day
    refresh expiry is hard-coded in four places (authController.js:179, 252, 327, 437).
  - Helmet runs with defaults and no CSP written for this client.
- Fix: a 1 MB global body limit, with a larger limit only on the upload route until phase 4.
  A `TRUST_PROXY` setting. A Redis store for rate limits (`rate-limit-redis`, or Upstash for
  serverless), falling back to memory in development. One cookie-options helper driven by env.
  Derive the expiries from `JWT_EXPIRE` and `JWT_REFRESH_EXPIRE` with `ms`. A CSP that allows self
  plus Google Fonts.
- Tests: a payload over 1 MB returns 413. Cookie options follow the env.

### SEC-15 Gaps in the audit trail
- Problems:
  - The ActivityLog enum (server/models/ActivityLog.js:13-34) has no customer, KYC, document,
    note, or loan-deletion actions, and `targetModel` allows only User and Loan. The customer
    controller therefore logs customer events as USER_CREATED, USER_UPDATED, or USER_DELETED with
    `targetModel: 'User'` and a Customer id (customerController.js:24-31, 151-158, 183-190,
    381-388, 420-427).
  - Document review, KYC submission, loan notes, and loan deletion write nothing.
  - `deleteUser` (userController.js:173) hard-deletes users who may own loans, customer profiles,
    and audit entries.
- Fix:
  - Add these actions: CUSTOMER_CREATED, CUSTOMER_UPDATED, CUSTOMER_DELETED, KYC_SUBMITTED,
    KYC_VERIFIED, KYC_REJECTED, DOCUMENT_UPLOADED, DOCUMENT_VIEWED, DOCUMENT_VERIFIED,
    DOCUMENT_REJECTED, DOCUMENT_DELETED, RISK_ASSESSED, LOAN_NOTE_ADDED, LOAN_DELETED, and
    SESSION_REVOKED. Add Customer to `targetModel`.
  - Record before and after values for the changed allowlisted fields, never secrets.
  - Make ActivityLog append-only: model hooks reject updates and deletes.
  - Replace the hard delete of users who have related records with deactivation and
    anonymization.
  - Update the filters on the Activity Logs page.
- Tests: each event writes the expected entry. Deleting a user who has loans deactivates the
  account instead.

### SEC-16 Demo credentials are exposed
- Problem: client/src/pages/Login.jsx:172-193 shows the demo accounts and their password pattern
  in every build. server/seeds/seedAdmin.js prints passwords and has no production guard.
- Fix: show the demo block only when `import.meta.env.DEV` or `VITE_SHOW_DEMO_ACCOUNTS=true`.
  The seed refuses to run when `NODE_ENV=production` unless given `--force`, and prints passwords
  only in development. Seeded accounts get `mustChangePassword: true`. Until the password is
  changed, `protect` returns 403 with code `PASSWORD_CHANGE_REQUIRED` for every route except
  change-password, me, and logout.
- Tests: the production build hides the block, the seed guard works, and the forced password
  change works.

## When you finish

- Follow the Definition of Done in AGENTS.md.
- Update the README "Security Features" table and the API tables (logout-all, sessions, CSRF,
  verify-2fa contract).
- Update row 1 of `.pi/ROADMAP.md`. List each SEC id as fixed, already fixed, or deferred, with the
  reason.
- Under "Out of scope findings", list anything new you found.
