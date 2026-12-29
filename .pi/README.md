# pi harness for LoanVault

This folder sets up the [pi coding agent](https://pi.dev) for this repository. It contains project
settings, prompt templates (slash commands), skills, and the product roadmap. AGENTS.md at the
repository root holds the project rules. pi loads it automatically in every session.

## Install and start

pi needs Node.js 22.19 or newer.

```powershell
# Windows installer
powershell -c "irm https://pi.dev/install.ps1 | iex"

# or with npm
npm install -g --ignore-scripts @earendil-works/pi-coding-agent
```

Then, from the repository root:

```powershell
pi
```

1. When pi asks whether to trust this project, say yes. The settings, prompts, and skills in
   `.pi/` load only for trusted projects.
2. Run `/login` to connect a model provider, then choose a model.
3. After editing anything in `.pi/`, run `/reload` in the open session.

## What is in this folder

| Path | Purpose |
|------|---------|
| `settings.json` | Project settings: high thinking level, extra search tools (grep, find, ls), skill commands on |
| `ROADMAP.md` | Phase order and status, subscription packages, tech stack, compliance pointers, backlog |
| `prompts/*.md` | Slash commands. The file name is the command: `prompts/fix-security.md` runs as `/fix-security` |
| `skills/loan-math/` | Money, interest, schedule, allocation, and penalty rules, with reference values for tests |
| `skills/secure-endpoint/` | Checklist for every server route: auth, ownership, tenant scope, allowlists, audit, tests |

pi loads a skill automatically when a task matches its description. You can also invoke one
directly, for example `/skill:loan-math`.

## Commands, in the order to run them

Run one phase per session, on its own branch. After each phase, run `/verify-phase <name>`, review
the diff yourself, and commit. pi does not commit unless you ask it to.

| Order | Command | What it does | Example |
|-------|---------|--------------|---------|
| 0 | `/setup-quality-gates` | Tests, lint, CI, Docker services, env validation, logging | `/setup-quality-gates` |
| 1 | `/fix-security` | SEC-01 to SEC-16, with regression tests | `/fix-security SEC-01 SEC-02` |
| 2 | `/fix-bugs` | BUG-01 to BUG-30, by priority | `/fix-bugs P0` |
| 3 | `/remove-emoji` | Removes emoji from the README, UI, emails, and logs, and adds `npm run check:emoji` | `/remove-emoji strict` |
| 4 | `/document-storage` | KYC files move to private S3-compatible storage | `/document-storage use Cloudflare R2` |
| 5 | `/multi-tenant` | Organizations, memberships, permissions, isolation, onboarding, platform console | `/multi-tenant` |
| 6 | `/subscription-plans` | Packages, entitlements, limits, trials, billing | `/subscription-plans manual-only` |
| 7 | `/loan-products` | Products, interest methods, exact schedules, disclosure statement | `/loan-products` |
| 8 | `/repayments` | Payment posting, penalties, collectors, receipts | `/repayments` |
| 9 | `/capital-ledger` | Capital, cash accounts, funds, double-entry ledger, capital dashboard | `/capital-ledger` |
| 10 | `/notifications` | Email, SMS, and in-app notifications, reminders, jobs | `/notifications semaphore` |
| 11 | `/reports` | Reports with definitions, dashboards, CSV, XLSX, and PDF exports | `/reports aging par` |
| 12 | `/online-collections` | GCash, Maya, card, and bank payments through each lender's own account | `/online-collections paymongo` |
| any | `/verify-phase` | Checks a finished phase and updates the roadmap | `/verify-phase fix-security` |

Phase 3 (`/remove-emoji`) does not depend on the security fixes. Run it first if you want the
README cleaned up right away.

## Branches

The review was done on the local branch `development-1.1.0`. Note that:

- `origin/development-v1.1.1` is newer. It already fixes BUG-01 and part of BUG-07.
- `origin/production-v1.1.1` deploys the API to Vercel, and the client is hosted on Netlify. BUG-28
  to BUG-30 come from that setup.

Choose a base branch before phase 0. Every prompt asks pi to confirm it.

## House rules that every prompt enforces

- No emoji anywhere: UI, toasts, emails, logs, docs, or commits.
- Plain, professional wording, and no controls that do nothing.
- Server changes follow the secure-endpoint checklist. Money follows the loan-math rules.
- Every phase ends with tests run, docs updated, and the roadmap status updated, and failures are
  reported as failures.
