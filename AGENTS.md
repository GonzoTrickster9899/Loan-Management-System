# AGENTS.md - LoanVault (Loan Management System)

This file is loaded automatically by the pi coding agent (and other agents that read AGENTS.md).
It tells you how this repository works and the rules you must follow in every session.

## What this project is

LoanVault is a MERN loan management system localized for the Philippines (PHP currency,
barangay/province addresses, PH government ID types). Today it is a single-lender app with
four roles: admin, loan_officer, manager (approver), customer (borrower).

Direction: turn it into a multi-tenant SaaS that lending businesses subscribe to, so each
lender can track the capital it lends, its borrowers, loans, repayments, and income.
The plan, phase order, subscription packages, and tech stack decisions live in
`.pi/ROADMAP.md`. Read it before starting any feature work.

## Repository layout

```
package.json            Root scripts: dev, build, test, lint, format, test:e2e
docker-compose.yml      Local MongoDB replica set, Redis, MinIO, Mailpit
e2e/                    Playwright smoke test; e2e/support/start-api.cjs runs the API for it
server/                 Express 4 + Mongoose 8 API (CommonJS)
  app.js                Express app: middleware and routes. Connects to nothing on import.
  server.js             Entry point: connects, listens, shuts down on SIGINT/SIGTERM; exports the app for Vercel
  config/               env.js (validated settings), logger.js (pino, redaction), database.js, email.js, roles.js
  controllers/          authController, userController, loanController, customerController
  middleware/           auth.js (protect, restrictTo, hasPermission), validation.js, errorHandler.js,
                        rateLimiters.js, requireDatabase.js (503 when MongoDB is unreachable)
  test/                 Vitest + Supertest; setup.js, support/ (createUser, agentFor, factories)
  models/               User, Loan, Customer (embedded KYC documents), ActivityLog
  routes/               authRoutes, userRoutes, loanRoutes, customerRoutes
  seeds/seedAdmin.js    Demo accounts
  utils/                apiHelpers (AppError, catchAsync, sendSuccess, sendError), tokenUtils, emailTemplates
client/                 React 18 + Vite 5 + Tailwind 3 + DaisyUI 4 (ESM)
  src/App.jsx           Routes; ProtectedRoute wraps role-restricted pages
  src/context/          AuthContext (login, 2FA, refresh), ThemeContext (loanlight / loandark)
  src/pages/            One file per screen
  src/utils/api.js      Axios instance with refresh-token interceptor
  src/utils/helpers.js  Role constants (mirror of server/config/roles.js), labels, formatters
.pi/                    pi harness: settings, prompts (/commands), skills, roadmap
```

## Commands

Run from the repository root unless noted. The maintainer develops on Windows, so prefer
commands that work in PowerShell and Git Bash alike.

| Task | Command |
|------|---------|
| Install everything | `npm run install:all` |
| Dev (API :5000 + Vite :5173) | `npm run dev` |
| API only | `npm run server:dev` |
| Client only | `npm run client:dev` |
| Seed demo accounts | `cd server && npm run seed` |
| Build client | `npm run build` |
| All tests (server, then client) | `npm test` |
| Server tests / client tests | `npm run test:server` / `npm run test:client` |
| Server test coverage | `cd server && npm run test:coverage` |
| End-to-end smoke test | `npm run test:e2e` (once: `npx playwright install chromium`) |
| Lint | `npm run lint` (132 errors in existing code, listed in `.pi/ROADMAP.md`; add no new ones) |
| Format / check formatting | `npm run format` / `npm run format:check` |
| Local services (optional) | `docker compose up -d`, then `docker compose ps` |
| Emoji check | Not set up yet. `/remove-emoji` adds `npm run check:emoji`. Until then, say that it does not exist. |

Configuration: copy `server/.env.example` to `server/.env`. The API validates it at startup and
names any missing or invalid setting. In development, emails are printed to the API log instead
of being sent (`EMAIL_TRANSPORT`).

Tests for known bugs are skipped and named with their SEC or BUG id. When you fix an item, remove
the `.skip` from its tests and show them passing.

## Branches and deployment (as of 2026-11-25)

- `main`: older baseline. `development-1.1.0` (local) was reviewed for the SEC and BUG catalog.
- `origin/development-v1.1.1`: newer than `development-1.1.0`, with BUG-01 and part of BUG-07
  fixed. Confirm the base branch with the user before starting a phase.
- `origin/production-v1.1.1`: deploys the API to Vercel as a serverless function
  (`server/vercel.json`), with the client on Netlify. While this holds:
  - no long-running processes inside the API (workers need their own host, or cron-triggered
    endpoints);
  - request bodies are capped at 4.5 MB;
  - the in-memory rate-limit store is per instance;
  - the client and the API are on different sites, so cookies are not first-party (BUG-28).

## Conventions already in the code

- Server responses use the envelope `{ status: 'success' | 'fail' | 'error', message, data }`
  through `sendSuccess` / `sendError` in `server/utils/apiHelpers.js`.
- Controllers are wrapped in `catchAsync`. Throw `AppError(message, statusCode)` for expected errors.
- Request validation uses express-validator chains in `server/middleware/validation.js`.
- Auth: short-lived access JWT + rotating refresh token (hashed in `User.refreshTokens`),
  httpOnly cookies, optional TOTP 2FA, lockout after 5 failed logins.
- Role constants exist twice (`server/config/roles.js`, `client/src/utils/helpers.js`). Keep them
  in sync until a shared permission map replaces both.
- UI: DaisyUI components, themes `loanlight` and `loandark`, icons from `react-icons/hi2`,
  toasts from `react-hot-toast`, currency through `formatCurrency` (en-PH, PHP).
- Tailwind cannot see class names built at runtime (`bg-${color}/10`). Use static class maps.

## Rules (apply to every task)

1. **No emoji anywhere.** Do not add emoji or pictographic symbols to UI text, toasts, toast
   icons, email templates, console/log output, README or other docs, code comments, commit
   messages, or PR descriptions. For a visual cue in the UI, use a `react-icons/hi2` icon. In
   logs, use plain prefixes such as `[db]` or `[server]`. In docs, use plain headings. The
   maintainer considers emoji harmful to the user experience. Allowed non-ASCII: the peso sign
   produced by `Intl.NumberFormat`, the copyright sign in legal footers, and real names or
   addresses in data.
2. **Plain, professional UX writing.** Sentence case, short labels, no hype claims, and no
   controls or indicators that do nothing (fake notification dots, a "Remember me" box with no
   behavior). State errors plainly and say what the user can do next.
3. **Security invariants for server code.** Follow the `secure-endpoint` skill whenever you touch
   `server/routes`, `server/controllers`, or `server/middleware`. In short:
   - Never spread `req.body` into a create or update. Pick allowlisted fields per role.
   - Every route that takes an `:id` checks ownership (borrower) or scope (tenant, once
     multi-tenant lands) before reading or writing. Respond 404 for records outside the
     caller's scope.
   - Borrowers can never set status, KYC, risk, interest, approval, or audit fields.
   - Never interpolate user data into HTML strings (emails, `document.write`, `innerHTML`)
     without escaping.
   - Do not weaken rate limiting, lockout, token rotation, or 2FA.
   - Write an ActivityLog entry for every state change on loans, customers, KYC, users,
     money, and billing.
4. **Money and interest.** Follow the `loan-math` skill for any amount, rate, schedule, payment,
   or penalty code. New money fields are integer centavos. Never compute money with ad hoc
   float arithmetic. Always state the rate period (monthly or annual).
5. **Scope discipline.** Do what the prompt asks. If you find other problems, list them at the
   end under "Out of scope findings" instead of fixing them silently.
6. **Known issues are catalogued.** Security issues are SEC-xx in `.pi/prompts/fix-security.md`;
   functional bugs are BUG-xx in `.pi/prompts/fix-bugs.md`. Reference these IDs in commits and
   summaries. Do not re-fix an item that is already fixed: check the code first.
7. **Git.** Do not commit, push, or open PRs unless the user asks. Suggested branch names:
   `fix/<topic>`, `feature/<topic>`. Never commit `.env` files or secrets.
8. **Cross-platform.** Scripts must run on Windows. Use Node scripts, `cross-env`, and `rimraf`
   instead of bash-only syntax in package.json.

## Definition of done

A task is done only when all of these hold:

1. The client builds (`npm run build`) and the API starts without errors.
2. Tests cover the change and pass (`npm test`), once the test harness exists. Before that,
   describe the manual verification you performed and say clearly that no automated tests exist.
3. Lint passes (`npm run lint`) and the emoji check passes (`npm run check:emoji`), if configured.
4. Changed server code passes the `secure-endpoint` checklist.
5. README sections (API endpoint tables, setup, env vars) match the new behavior.
6. The status checklist in `.pi/ROADMAP.md` is updated.
7. Your final message lists: files changed, commands run with their results, what was not done,
   and follow-ups. Report failures as failures.
