---
description: Phase 0 - add test runners, lint, CI, local Docker services, env validation, and structured logging before any fixes
argument-hint: "[extra instructions]"
---
# Phase 0: quality gates

Additional instructions from the user: ${@:-none}

## Goal

The repository has no automated tests, no linter, and no CI. Its lockfiles exist but are not
tracked by git. Every later phase has to prove that its change works, so build that harness first.

This phase changes no behavior. When a baseline test exposes a known bug, keep the test, mark it
skipped with the SEC or BUG id in its name, and leave the fix to phase 1 or 2. The one exception
is BUG-01, the broken import in `client/src/components/common/ProtectedRoute.jsx:2`: the client
cannot build without that fix, so make it here and note it.

## Before you start

- Ask the user which branch to base the work on. `origin/development-v1.1.1` is newer than the
  local `development-1.1.0`, and `origin/production-v1.1.1` adds a Vercel deployment
  (`server/vercel.json`). Keep whatever deployment files the chosen branch has working.
- Read `.pi/ROADMAP.md`. This phase sets up the tools listed there for phase 0.

## Tasks

### 1. Separate app construction from startup

- Move Express app setup from `server/server.js` into `server/app.js`. It exports the app and does
  not listen or connect at import time.
- `server/server.js` keeps exporting the app, which Vercel's `@vercel/node` build uses. It connects
  to MongoDB and listens only when run directly (`require.main === module`). It shuts down cleanly
  on SIGINT and SIGTERM: close the server, then disconnect Mongoose.
- For serverless, add a small middleware that awaits a cached connection promise before handling
  `/api` requests, and returns 503 with a JSON error if the database is unreachable.
- `npm start`, `npm run dev`, and the Vercel deployment must keep working.

### 2. Server tests

- Use Vitest, Supertest, and mongodb-memory-server. Use `MongoMemoryReplSet` with one member, so
  later phases can use transactions.
- `server/test/setup.js` starts the database, sets test env values (JWT secrets, `NODE_ENV=test`),
  and clears the collections between tests.
- Helpers: `createUser(role, overrides)`, `agentFor(role)` (logs in and keeps the cookies), and
  factories for customers and loans.
- Baseline tests for current behavior:
  - register, verify email, log in;
  - lockout after 5 failed logins;
  - refresh-token rotation;
  - the loan workflow draft, submitted, under_review, approved, disbursed, each step by the right
    role;
  - customer creation and KYC submission;
  - the admin-only user list.
- Skipped tests describing SEC-01, SEC-02, SEC-04, SEC-05, BUG-02, and BUG-04, for phases 1 and 2
  to turn on.
- Server scripts: `test`, `test:watch`, `test:coverage`.

### 3. Client tests

- Use Vitest, React Testing Library, jsdom, and MSW.
- Baseline tests: Login renders and submits; ProtectedRoute redirects anonymous users;
  `formatCurrency` formats PHP.
- Client scripts: `test`, `test:watch`.

### 4. Lint and format

- An ESLint flat config. Client: `eslint-plugin-react`, `react-hooks`, and `jsx-a11y`, with
  `react-hooks/exhaustive-deps` as a warning. Server: Node globals and CommonJS.
- Prettier configured to match the current style. Read the code first: 2 spaces, single quotes,
  semicolons.
- Root scripts: `lint`, `lint:fix`, `format`, `format:check`.
- Apply only automatic formatting fixes. List the remaining lint errors by rule and count; do not
  refactor to silence them.

### 5. Root scripts and lockfiles

- Root `test` runs the server and client tests. Root `lint` runs both lint setups.
- Use `cross-env` wherever a script sets environment variables, so the scripts run on Windows.
- Track `package-lock.json`, `server/package-lock.json`, and `client/package-lock.json`. Stage
  them, but do not commit unless the user asks. CI uses `npm ci`.

### 6. Local services (optional for developers, required for later phases)

- Add `docker-compose.yml` with:
  - `mongo:7` running as a single-node replica set `rs0`, with an init healthcheck;
  - `redis:7`;
  - `minio`, with a job that creates the bucket;
  - `mailpit` for SMTP capture (SMTP on 1025, web UI on 8025).
- Update `server/.env.example`:
  - the replica-set connection string
    (`mongodb://localhost:27017/loan_management_db?replicaSet=rs0&directConnection=true`);
  - `REDIS_URL`;
  - `S3_*` variables (unused until phase 4);
  - `EMAIL_TRANSPORT=console|smtp`, with SMTP pointed at Mailpit;
  - `NODE_ENV=development` as the local default.
- Add a README section "Local services with Docker". Docker stays optional, and the app still runs
  against a plain local MongoDB.

### 7. Configuration validation

- Add `server/config/env.js`, using envalid or zod, loaded first by `app.js`.
- Required: `NODE_ENV`, `MONGODB_URI`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `CLIENT_URL`.
- In production the two secrets are at least 32 characters, differ from each other, and are not
  the `.env.example` placeholders.
- On failure, print the missing or invalid names, never their values, and exit (or throw on
  serverless).

### 8. Structured logging

- Use pino and pino-http in place of morgan and `console.*` in `app.js`, `server.js`,
  `config/database.js`, `config/email.js`, and `middleware/errorHandler.js`.
- Redact `authorization`, `cookie`, `password`, `token`, `refreshToken`, `fileData`, and
  `twoFactorSecret`.
- Use pino-pretty in development only.
- Log messages are plain text without emoji. If `/remove-emoji` has not run yet, rewrite only the
  lines you touch.

### 9. CI

- Add `.github/workflows/ci.yml`. It runs on push and pull_request, on Node 22, caches npm, runs
  `npm ci` in the root, server, and client, then lint, the server tests, the client tests, and the
  client build.
- Leave a commented placeholder step for `npm run check:emoji`; `/remove-emoji` adds it.
- Add a Playwright config and one smoke test (each demo role logs in and sees the dashboard), run
  with `npm run test:e2e`. Run it in CI only through a manual trigger, until it is stable.

## Done when

- `npm test` passes, with the known-bug tests skipped and named. `npm run lint` runs, and its
  remaining errors are listed. `npm run build` passes. The API starts locally.
- `docker compose up` starts all services, or you state that Docker is not available on this
  machine and what you could not verify.
- The README has "Testing" and "Local services with Docker" sections, and the command table in
  AGENTS.md is updated to the real commands.
- Row 0 of `.pi/ROADMAP.md` is updated.
- Follow the Definition of Done in AGENTS.md.
