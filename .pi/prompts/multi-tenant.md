---
description: Phase 5 - turn the single-lender app into a multi-tenant SaaS with organizations, memberships, permission-based access, tenant isolation, onboarding, and a platform console
argument-hint: "[extra instructions]"
---
# Phase 5: multi-tenant organizations

Additional instructions from the user: ${@:-none}

## Goal

Many independent lending businesses (tenants) use one LoanVault deployment. Each one sees only its
own borrowers, loans, money, users, and audit trail. The platform operator manages tenants from a
separate console. This phase is the foundation for subscriptions (phase 6) and for every lending
feature after it.

## Prerequisites

Phases 0 to 4 are done. Read `.pi/ROADMAP.md` (personas and product direction) and load the
`secure-endpoint` skill. Tenant isolation is the most important property of this phase: a single
query without the tenant scope is a data breach.

## Data model

- **Organization**
  - `name`, `slug` (unique, URL-safe), `legalName`.
  - `registration { secRegistrationNo, certificateOfAuthorityNo, tin }`.
  - `contact { email, phone, address }`.
  - `timezone` (default `Asia/Manila`), `currency` (default `PHP`).
  - `status`: `trialing`, `active`, `past_due`, `suspended`, or `closed`.
  - `settings`: `requireDifferentApprover` (default true), `kycRetentionMonths`, interest and
    penalty caps, and the data that later phases need (notification windows and so on).
  - `branding { logoKey, displayName }`, `createdBy`, timestamps.
- **Membership**
  - `user`, `organization`, `role`.
  - `status`: `invited`, `active`, or `disabled`.
  - `invitedBy`, `joinedAt`.
  - Unique on `user` with `organization`.
  - One user, and one email, can belong to several organizations. A borrower of two lenders has one
    login and two memberships.
- **User**: stays the global identity (email, password, 2FA, sessions). Move `role` to Membership.
  Add `platformRole`: `platform_admin` or null.
- **Invitation**: `organization`, `email`, `role`, `tokenHash`, `expiresAt` (7 days), `invitedBy`,
  `acceptedAt`.
- **Tenant field on every tenant model.** Add `organization` (required and indexed) to Customer,
  Loan, Document, Counter, ActivityLog (nullable only for platform events), and every model that
  later phases create. Unique indexes become compound: `organization` with `loanNumber`, with
  `customerId`, and with `user` on Customer. Counters are per organization.

## Roles and permissions

- Tenant roles: `owner`, `admin`, `loan_officer`, `manager` (approver), `collector`, `cashier`,
  `investor` (read-only, used in phase 9), and `customer` (borrower).
- Create one permission map in `shared/permissions.json`. The server reads it with `require`, and
  the client imports the JSON through Vite. It replaces the duplicated role constants in
  `server/config/roles.js` and `client/src/utils/helpers.js`.
- Permissions:

| Permission | owner | admin | loan_officer | manager | collector | cashier | investor | customer |
|------------|-------|-------|--------------|---------|-----------|---------|----------|----------|
| org.manage | yes | yes | | | | | | |
| org.billing | yes | | | | | | | |
| users.manage | yes | yes | | | | | | |
| customers.view | yes | yes | yes | yes | yes | yes | | own |
| customers.edit | yes | yes | yes | | | | | own, limited |
| kyc.review | yes | yes | yes | | | | | |
| risk.assess | yes | yes | yes | yes | | | | |
| loans.view_all | yes | yes | yes | yes | assigned | yes | fund only | own |
| loans.create_for_borrower | yes | yes | yes | | | | | |
| loans.process | yes | yes | yes | | | | | |
| loans.approve | yes | yes | | yes | | | | |
| loans.reject | yes | yes | yes | yes | | | | |
| loans.disburse | yes | yes | | yes | | yes | | |
| products.manage | yes | yes | | | | | | |
| payments.post | yes | yes | yes | | yes | yes | | |
| payments.reverse | yes | yes | | yes | | | | |
| ledger.view | yes | yes | | yes | | yes | fund only | |
| ledger.post | yes | yes | | | | yes | | |
| reports.view | yes | yes | yes | yes | | yes | fund only | |
| audit.view | yes | yes | | | | | | |

- Server: replace `restrictTo` with `requirePermission('loans.approve')`. Scoped permissions
  (own, assigned, fund only) are resolved by the access loaders from SEC-02 and SEC-04.
- Client: add a `useCan(permission)` hook and drive the navigation, buttons, and routes from it.
  This settles BUG-10 for good.
- A test fails if a permission named in a route or the UI is missing from the map.

## Request context and isolation

- The access token carries `sub` (user id) and `org` (active organization id). On each request,
  `resolveTenant` loads the active Membership, cached for at most 60 seconds, so that role changes
  and removals apply quickly. It sets `req.tenant`, `req.membership`, and `req.permissions`. A
  missing or disabled membership gets 403. A suspended organization gets 403 with code
  `ORG_SUSPENDED`; phase 6 refines this with the billing rules.
- `POST /api/auth/switch-organization { organizationId }` re-issues tokens for another active
  membership. Show an organization switcher in the top bar when the user has more than one.
- Enforce isolation twice:
  1. Controllers always put `organization: req.tenant._id` in their queries.
  2. A Mongoose plugin, `tenantScope`, reads the tenant from AsyncLocalStorage. It adds the
     filter to find, findOne, count, update, delete, and aggregate (as the first `$match`). It
     sets the organization on save, and refuses a mismatch. It throws when a tenant model is
     queried with no tenant context (fail closed). Platform jobs and migrations opt out
     explicitly with `withoutTenantScope(fn)`, and every opt-out is logged.

## Onboarding

- **Business signup** (public, `/signup`): owner name, email, password, organization name, mobile
  number, and SEC registration number (optional at signup, required before going live). This
  creates the user, the organization, and an owner membership, and phase 6 adds a trial
  subscription. The owner verifies the email, then sees an onboarding checklist: business details,
  invite staff, first loan product (phase 7), add capital (phase 9).
- **Staff invitations**: owners and admins invite an email address with a role. Accepting the
  invitation creates the user if it is new, or adds a membership if the user already exists. The
  invitation email uses escaped templates (SEC-11).
- **Borrower registration**: the existing `/register` becomes organization-specific. Borrowers use
  a public page at `/o/:slug/register`, or an invitation link from staff. Either way they get a
  `customer` membership in that organization.

## Platform console

- `/api/platform/*` requires `platformRole: 'platform_admin'` and 2FA enabled on the account.
- Features: list organizations (status, created, member and loan counts; phase 6 adds the plan),
  view an organization's details and audit log, and suspend or reactivate it with a reason (logged).
- Support access to tenant data is out of scope. If the user wants it later, it must be read-only,
  time-limited, justified by a reason, announced with a banner, and fully logged.
- The client gets a `/platform` route group with its own layout.

## Migration of existing data

Add `server/scripts/migrate-to-multitenant.js`:

- Create one organization from `DEFAULT_ORG_NAME`.
- Create memberships from each `User.role`. The first admin becomes the owner, and the other
  admins stay admins.
- Backfill `organization` on Customer, Loan, Document, Counter, and ActivityLog.
- Rebuild the indexes.
- Set `platformRole` for `PLATFORM_ADMIN_EMAIL`.
- Requirements: `--dry-run`, idempotent, and a final report of counts.

## Seed

Seed two clearly fictional organizations, "Demo Lending A" and "Demo Lending B", each with staff in
every role and a few borrowers, so isolation can be shown. Do not use the names of real lenders.

## Tests

- **Isolation sweep**: a test builds a table of every tenant-scoped route, creates data in both
  organizations, calls each route as an organization A user with organization B ids, and expects
  404. It also checks that no list response contains an organization B id. Make the test fail when
  a new route is added without an entry in the table.
- The plugin throws without a tenant context, and works inside `withoutTenantScope`.
- A disabled membership gets 403. Switching organizations changes the scope.
- The permission matrix: one allowed role and one denied role per permission.
- Invitations: accept as a new user, accept as an existing user, expired invitation, reused
  invitation.
- The migration script on fixtures (dry run, real run, repeat run).

## Out of scope

Plans and limits (phase 6), branches (backlog), SSO (Enterprise, later), and custom domains.

## When you finish

Follow the Definition of Done in AGENTS.md, update row 5 of `.pi/ROADMAP.md`, and document the
tenant model, roles, and migration steps in the README.
