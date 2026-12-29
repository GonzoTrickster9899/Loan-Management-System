---
name: secure-endpoint
description: Checklist for adding or changing an Express route, controller, middleware, or Mongoose query in LoanVault. Covers authentication, role and permission checks, ownership and tenant scoping, field allowlists, validation, query hardening, audit logging, and required tests. Use whenever you create or modify files under server/routes, server/controllers, server/middleware, or server/models.
---

# Secure endpoint checklist

Work through every item for each route you add or change. Put the result in your final summary
as a short table (route, items checked, tests added).

## 1. Authentication and authorization

- [ ] The route is behind `protect` unless it is intentionally public (login, register,
      password reset, webhooks). Public routes have a strict rate limiter.
- [ ] A role or permission check runs before the controller (`restrictTo(...)` today; a
      permission check such as `can('loan.approve')` once the shared permission map exists).
- [ ] The client hides actions the server would reject. Client role checks match the server.
      A button that always returns 403 is a bug.

## 2. Ownership and scope (the most common bug in this codebase)

- [ ] Every handler that loads a record by `:id` verifies the caller may access it:
  - Borrower: `loan.borrower` equals `req.user._id`, or `customer.user` equals `req.user._id`.
    Compare ids as strings with `.equals()` or `String(a) === String(b)`. After `.populate()`,
    compare `doc.user._id`, not `doc.user`.
  - Staff: once multi-tenant lands, `record.organization` equals `req.tenant._id`. Put the
    scope in the query (`findOne({ _id, organization })`), not in a check after loading.
- [ ] Records outside the caller's scope return 404 (not 403), so ids cannot be enumerated.
- [ ] Nested resources (documents, notes, installments, payments) check the parent's scope.

## 3. Input handling

- [ ] No `...req.body` spread into `create`, `findByIdAndUpdate`, or `Object.assign`. Use a
      per-role allowlist helper, for example `pick(req.body, ALLOWED_FIELDS[req.user.role])`.
- [ ] Server-controlled fields are never taken from the client: `status`, `kyc.*`,
      `riskProfile.*`, `interestRate` (borrower), `approvedBy`, `loanOfficer`, `organization`,
      `createdBy`, counters, numbers, money totals, and `statusHistory`.
- [ ] An express-validator chain covers every accepted field: type, length, enum, numeric range.
      Reject unknown enum values instead of ignoring them.
- [ ] Zero is a valid number. Use `!== undefined` or `??`, never `||`, when defaulting
      numeric input.

## 4. Query hardening

- [ ] Query-string filters are coerced to strings or validated against an enum, so qs objects
      such as `status[$ne]=x` cannot inject operators.
- [ ] Free-text search escapes regex metacharacters
      (`s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')`) and is length-limited (100 characters).
- [ ] `sortBy` is checked against a per-endpoint allowlist. `limit` is capped (default 10,
      max 100). `page` is at least 1.
- [ ] List queries use `.select()` or `.lean()` so secrets and large fields (`password`,
      `twoFactorSecret`, file data) are never returned.

## 5. State changes and integrity

- [ ] Workflow transitions are checked against an explicit allowed-transition map.
- [ ] Changes that touch money or more than one document run in a MongoDB transaction
      (this needs a replica set; the local docker-compose provides one).
- [ ] Sequence numbers (loan, customer, receipt, invoice) come from an atomic counter
      (`findOneAndUpdate` with `$inc` and `upsert`), never from `countDocuments() + 1`.
- [ ] Financial records (payments, journal entries, invoices) are immutable. A correction is
      a new reversing record, never an update or a delete.

## 6. Output and side effects

- [ ] User-supplied text placed into HTML (emails, print views) is escaped. Nothing is ever
      written with `document.write` or `innerHTML`.
- [ ] Files are served with a server-validated `Content-Type`, `Content-Disposition`, and
      `X-Content-Type-Options: nosniff`.
- [ ] An `ActivityLog` entry is written with the correct `action`, `targetModel`, and
      `targetId`. Add new enum values to `server/models/ActivityLog.js` when needed.
- [ ] Error messages do not reveal whether an email address or account exists.

## 7. Tests (supertest, once the harness exists)

For each route, add tests for:

- [ ] 401 without credentials.
- [ ] 403 for a role that is not allowed.
- [ ] 404 for a record owned by another borrower (and, after multi-tenant, another organization).
- [ ] 400 for invalid input, including an injected operator object and a forbidden field such
      as `status` or `kyc.status`.
- [ ] The success path, including the ActivityLog entry it writes.
