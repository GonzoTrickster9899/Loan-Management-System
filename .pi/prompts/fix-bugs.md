---
description: Phase 2 - fix functional bugs BUG-01 to BUG-30 from the code review, each with a test
argument-hint: "[BUG ids or a priority to limit scope, for example BUG-02 BUG-04 or P0]"
---
# Phase 2: functional bug fixes

Scope requested: ${@:-all items, P0 first, then P1, then P2}

These bugs come from a full review on 2026-11-25. Line numbers refer to branch `development-1.1.0`
(commit b6c4adb). Notes on the other branches:

- `origin/development-v1.1.1` already fixes BUG-01 and the "Amount" label part of BUG-07.
- `origin/production-v1.1.1` adds the Vercel deployment changes that BUG-28 to BUG-30 refer to.

Confirm the base branch with the user. Check each item before changing anything, and skip items
that are already fixed, with evidence.

Rules:

- Phase 1 (`/fix-security`) should be done first, because several fixes below assume its access
  loaders and allowlists. If it is not done, say which SEC items an item depends on.
- Write a failing test first wherever the harness allows (Supertest, Vitest, or React Testing
  Library), then fix.
- Load the `loan-math` skill for BUG-05 and BUG-06, and the `secure-endpoint` skill for any server
  change.
- Use plain UI copy and no emoji (AGENTS.md rules 1 and 2).

## P0: blocks a role or breaks production

### BUG-01 The client does not build
client/src/components/common/ProtectedRoute.jsx:2 imports `../context/AuthContext`, which resolves
to the nonexistent `src/components/context`. Commit b6c4adb introduced this; the earlier version
used `../../context/AuthContext`. Fix the path. Phase 0 may already have fixed it.

### BUG-02 Borrowers get 403 on their own customer profile
`getCustomer` (server/controllers/customerController.js:98-112) populates `user` and then compares
`customer.user?.toString()` with the caller id. A populated document does not stringify to its id.
Compare `customer.user?._id`, or use the SEC-02 loader. Test: a borrower can open their own profile.

### BUG-03 Borrowers cannot reach their own profile or KYC
Nothing in the nav leads borrowers to their profile. After creating one, `CustomerForm.jsx:98-100`
navigates to `/customers/:id`, which fails because of BUG-02. The error handler in
`CustomerDetail.jsx:61-64` then navigates to `/customers`, which is staff-only (App.jsx:100-107),
so the borrower lands on /unauthorized. Borrowers also cannot edit their profile (App.jsx:117-124).
- Add a "My profile" nav item for customers that opens `/my-profile`. That page loads
  `/customers/my-profile`, offers profile creation when none exists, and reuses CustomerDetail in a
  borrower mode that hides staff actions.
- Let borrowers edit their own allowed fields; SEC-05 locks identity fields after verification.
- Make the error navigation depend on the role.

### BUG-04 Duplicate loan and customer numbers
`Loan.js:112-118` and `Customer.js:264-270` number records with `countDocuments() + 1`. After any
deletion the next number collides with an existing one, and creation fails with a duplicate-key
error until the count catches up. Concurrent requests can collide as well.
- Add a `Counter` model and a `nextSequence(name)` helper that uses an atomic `$inc` with upsert.
- Add an idempotent script, `server/scripts/init-counters.js`, that seeds each counter from the
  highest existing number. Phase 5 later scopes counters per organization.
- Tests: create, delete, create works. Twenty parallel creates produce unique numbers.

### BUG-08 KYC uploads reach the 16 MB MongoDB document limit
Files are stored as base64 inside the Customer document (Customer.js:33-36,
customerController.js:235-242). Base64 adds about 33%, so three 5 MB files exceed the limit, and
every later save of that customer fails, including KYC review.
- Interim fix: compute the stored bytes per customer and reject, with 413 and a clear message, any
  upload that would push the document past 12 MB. Select `fileData` only in the download handler.
- Permanent fix: `/document-storage`.

### BUG-12 Loans that staff create are assigned to the staff member
`createLoan` uses `req.body.borrower || req.user._id` (loanController.js:10). `LoanCreate` has no
borrower field, yet App.jsx:67-74 lets admins and loan officers open `/loans/new`. Customer profiles
that staff create are never linked to a user account (`Customer.user` stays null), so their loan
history is always empty.
- When staff apply on a borrower's behalf, the form starts with a borrower picker: search customer
  profiles linked to an active user with role customer, and show the KYC status.
- The server validates the borrower and refuses staff accounts as borrowers.
- Add "Link to user account" on CustomerDetail for staff (search customer users without a profile).

### BUG-28 Production sessions likely end when the access token expires
On `origin/production-v1.1.1` the client runs on Netlify (the CORS fallback names
`loanvault-mern.netlify.app`) and the API on Vercel. Those are different sites. In production the
cookies use `sameSite: 'strict'` (tokenUtils.js:46, 53), so the browser sends neither cookie to the
API. The app works only through the localStorage Bearer token. `/auth/refresh` needs the refresh
cookie, so it cannot succeed, and users are sent to the login page once the 15-minute access token
expires.
- Verify this in the deployed app first: in the browser's network panel, check whether the refresh
  request carries a cookie, and report the result.
- Fix: make the API first-party. Either add a Netlify rewrite of `/api/*` to the API host, with
  status 200 (a proxy) and force on, and set `VITE_API_URL=/api`; or serve the client and the API
  from one registrable domain (for example `app.` and `api.` subdomains of a custom domain).
- Do not switch to `SameSite=None` third-party cookies; browsers block or partition them.
- Document the chosen topology in the README.
- This unblocks SEC-07.

### BUG-29 KYC uploads over about 3.3 MB fail on Vercel
Vercel serverless functions reject request bodies over 4.5 MB. Uploads are base64 JSON, about 33%
larger than the file, so the 5 MB limit the UI advertises (CustomerDetail.jsx:93, 552) cannot be
met in production.
- Interim fix: make the limit configurable (`MAX_UPLOAD_BYTES`, default 3 MB on serverless),
  enforce it on both client and server, and state it in the UI.
- Permanent fix: direct-to-storage uploads in `/document-storage`.

## P1: wrong results or broken flows

### BUG-05 Zero values are ignored
- `monthlyPayment` stays 0 when `interestRate` is 0, because the guard at Loan.js:121-134 requires
  a truthy rate.
- `processLoan` cannot set a 0% rate (loanController.js:175).
- `updateRiskProfile` cannot set a score of 0 (customerController.js:411).

Use `!== undefined` or `??`. Compute a zero-rate payment as amount divided by term, with the
loan-math rounding rules. Make `interestRate` default to `null` ("not set") instead of 0, and show
"Set during review" in the UI until it is set, so borrowers do not see a misleading payment.

### BUG-06 The interest label contradicts the calculation
`LoanCreate.jsx:36-44, 107` computes the estimate at 15% per year but labels it "15% Monthly". The
server treats `interestRate` as annual (Loan.js:123), and LoanDetail shows "APR"
(LoanDetail.jsx:126). Ask the user which rate was intended. If they do not say, keep the annual
math and change the label to "Estimate at 15% per year. The final rate is set during review." Put
the estimate rate in one constant in `helpers.js`. Phase 7 replaces it with product rates.

### BUG-07 Dollar signs in a peso system
These places use a dollar sign:
- "Amount" and "Monthly Income" labels: LoanCreate.jsx:92, 133.
- The minimum-amount messages: validation.js:78 and Loan.js:33.
- The loan-created activity log detail: loanController.js:25.

Use PHP wording and `formatCurrency`. `origin/development-v1.1.1` fixed only the Amount label.

### BUG-09 Upload errors are swallowed
`CustomerDetail.jsx:100-132` sends the request inside `FileReader.onload`, outside the try/catch.
`uploading` resets immediately in `finally`, so the button re-enables during the upload, failures
show no message, and the rejection goes unhandled. Wrap FileReader in a promise helper, await it
inside the try, and keep `uploading` true until the request settles.

### BUG-10 Managers see actions the server rejects
`CustomerDetail.jsx:230` treats managers as staff, so they see:
- Edit (CustomerDetail.jsx:252-256), although the route allows only admins and loan officers
  (App.jsx:117-124);
- Review KYC (364-366) and the document Review button (397-399), although the server allows only
  admins and loan officers (customerRoutes.js:29, 37).

The customer list also calls `/customers/stats` for managers (CustomerList.jsx:40), and the server
answers 403 (customerRoutes.js:10), so the statistics never appear for them.

Default policy, matching the server: managers can view and assess risk, but they do not review KYC
and do not edit profiles. Drive both sides from one permission map, for example
`client/src/utils/permissions.js` mirroring `server/config/roles.js`, with a test that fails when
the two differ. `hasPermission` and most PERMISSIONS in roles.js are unused today; wire them in or
remove the dead entries. Phase 5 replaces this map.

### BUG-11 KYC status dead ends and invalid transitions
- After a rejection the UI offers no way to resubmit (CustomerDetail.jsx:361-363 shows Submit only
  for `in_progress`).
- `submitKYC` (customerController.js:336-353) accepts any status, so a verified KYC can be pushed
  back to `pending_review`, and a profile whose documents were all rejected can be submitted.
- `reviewKYC` (356-391) can verify a profile that was never submitted or has no verified government
  ID.

Add an explicit transition map:
- `not_started`, `in_progress`, or `rejected` to `pending_review`: requires at least one government
  ID that is not rejected.
- `pending_review` to `verified`: requires at least one verified government ID and no pending
  documents.
- `pending_review` to `rejected`: requires a reason.
- `verified` to `in_progress`: only when identity fields change, or when staff reopen it with a
  reason.

Show Resubmit after a rejection. An upload after a rejection sets the status to `in_progress`.

### BUG-13 The last admin can be locked out
The `updateUser` guard (userController.js:105-111) treats a missing `role` as a role change. So:
- Toggling `isActive` on the last admin fails with a misleading "Cannot change the role" message.
- The edit modal (UserManagement.jsx:226-232) always sends `role`, so it can deactivate the last
  active admin.
- Admins can also deactivate or demote themselves.

Check the resulting state instead: after the update, at least one active admin must remain. Block
self-deactivation and self-demotion, and correct the messages.

### BUG-14 Email normalization differs between code paths
Register, login, and forgot-password run `normalizeEmail()` (validation.js:21, 37, 43), which by
default removes dots from Gmail addresses. Admin `createUser` and `updateUser`
(userController.js:66-82, 116) store the raw address. A user that an admin creates as
first.last@gmail.com can never log in. Customer emails are not normalized either.
- Use one normalization function everywhere, with the same options as the current validators, so
  existing accounts keep working. Apply it in the User and Customer schemas and in every validator.
- Add a script that normalizes existing emails and reports collisions instead of merging them.

### BUG-15 Backup codes cannot be entered
`Login.jsx:208-219` strips non-digits and caps the input at 6 characters, but backup codes are 8
hexadecimal characters (authController.js:497-499).
- Add a "Use a backup code" option with its own input. The server lowercases the code before
  hashing.
- Show how many backup codes remain on the Security page, and allow regenerating them (password
  plus a current code).

### BUG-16 Email verification can report failure after it succeeded
`VerifyEmail.jsx:10-20` sends the request in an effect, which React StrictMode runs twice in
development (main.jsx:7). The second call fails because the token was already used, and it can
overwrite the success state. Mail scanners that prefetch GET links can consume the token too.
- Guard the effect with a ref.
- Change the API call to `POST /auth/verify-email` with the token in the body.
- Keep the hash of the consumed token for 24 hours, so a repeat request returns "already verified"
  instead of an error.

### BUG-20 Unknown API routes return HTML in production (development branches)
On the development branches, server.js:85-90 registers `app.get('*')` for the SPA before the JSON
404 handler (93-98), so `GET /api/does-not-exist` returns index.html with status 200. Exclude
`/api` from the SPA fallback. The production branch removed the fallback; keep the branches
consistent.

### BUG-22 Schema problems
- `Loan.documents` (Loan.js:76-83) uses a key named `type`, so Mongoose compiles the field as
  `[String]` and drops `name`, `url`, and `uploadedAt`. This was confirmed by inspecting the
  compiled schema. Use `type: { type: String }`, or rename the field to `fileType`.
- Indexes are declared twice, once with `unique: true` and again with `schema.index`, for
  `User.email` (User.js:23, 113), `Loan.loanNumber` (Loan.js:6, 139), and `Customer.customerId`
  (Customer.js:66, 273). Mongoose warns about the duplicates. Remove the extra declarations.

### BUG-23 Loan detail crashes when the borrower account is gone
`getLoan` (loanController.js:102) reads `loan.borrower._id` after populate. If the user was
deleted, the value is null and borrowers get a 500. Guard it and return 404. SEC-15 stops hard
deletes.

### BUG-30 Serverless and deployment mismatches
- `config/database.js` calls `process.exit(1)` when the connection fails, and `connectDB` runs at
  import time without connection reuse. On serverless, each cold start reconnects, and a failure
  kills the function. Cache the connection, and return 503 when the database is unavailable.
- The CORS fallback origin on the production branch is `loanvault-mern.netlify.app`, with no
  scheme, so it never matches a browser Origin header. Use a comma-separated `CLIENT_URLS` list and
  validate the entries at startup.
- The README "Production Deployment" section says Express serves the React build. The production
  branch no longer does that. Describe the real topology.
- The production branch's `.env.example` sets `NODE_ENV=production`. Local copies should default to
  development.

## P2: polish and hygiene

### BUG-17 Development emails hide links
`config/email.js:13` prints only the text body. `resendVerification` (authController.js:586-590)
and the welcome email (103-107) have no text version, so the console shows "(HTML email)" with no
link. Give every email a text version, generated from the same template data.

### BUG-18 Broken toast grammar
`LoanDetail.jsx:44` builds "Loan" + action + "ed successfully", which produces "submited",
"approveed", and "disburseed". Use an explicit message per action.

### BUG-19 Dashboard and customer list icon colors are missing
`Dashboard.jsx:17-18` and the `StatMini` component in `CustomerList.jsx:52-53` build class names at
runtime from a `color` prop. Tailwind generates only the classes it finds written out in the
source, so `bg-error/10` and `bg-info/10` do not exist. Use a static map of complete class strings.

### BUG-21 Scripts and dependencies
- The root `client` script runs `npm start` (package.json:9), which the client does not define.
  Point it at `npm run preview`.
- The server depends on the deprecated `crypto` npm package (server/package.json:15). Node's
  built-in module is used anyway. Remove it.
- The server also lists `otplib` and `uuid`, which no code uses. Remove them.
- Keep `recharts` for phase 11, and correct the README until then.
- Add `"engines": { "node": ">=22" }`, since Node 18 and 20 are past end of life, and update the
  README prerequisites.
- The lockfiles exist but are untracked. Commit them if phase 0 did not.

### BUG-24 Lists send a request per keystroke and can show stale data
`LoanList.jsx:31`, `UserManagement.jsx:33`, and `CustomerList.jsx:48` refetch on every keystroke,
with no debounce and no cancellation, so a slow earlier response can overwrite a newer one.
CustomerList also fetches the list twice on mount (47-48). Pagination renders a button for every
page (LoanList.jsx:135).
- Debounce input by 300 ms.
- Drop stale responses with AbortController or TanStack Query.
- Use windowed pagination: first, previous, nearby pages, next, last.

### BUG-25 Misleading UI elements
- The bell always shows an unread dot, although no notifications exist (DashboardLayout.jsx:194-199).
- "Remember me" does nothing (Login.jsx:153-156).
- The login panel advertises "256-bit Encryption" (Login.jsx:86), which is not a property of this
  system.
- The README describes dashboard charts and customer statistics that do not exist.

Remove the dot and hide the bell until phase 10. Remove the checkbox, or make it remember only the
email. Replace the marketing tiles with accurate statements, such as "Role-based access",
"Two-factor sign-in", and "Audit trail". Correct the README.

### BUG-26 The seed script skips the demo users
`seedAdmin.js:15-19` exits as soon as any admin exists, so the officer, manager, and customer demo
accounts are never created on a database that already has an admin.
- Make the script idempotent per account.
- Add a customer profile linked to the demo borrower, so the KYC flow can be demonstrated.
- Keep the SEC-16 production guard.

### BUG-27 Risk factors cannot be edited
The risk modal (CustomerDetail.jsx:636-667) edits only level, score, and notes. The server and the
Risk tab support factors (customerController.js:403-416, CustomerDetail.jsx:451-464).
- Add a factor editor (factor, impact, detail).
- Validate factors on the server: at most 20, `impact` from the enum, and length limits.

## When you finish

- Follow the Definition of Done in AGENTS.md.
- Update row 2 of `.pi/ROADMAP.md`, listing each BUG id as fixed, already fixed, or deferred, with
  the reason.
- Correct every README section the fixes touched.
- Under "Out of scope findings", list anything new you found.
