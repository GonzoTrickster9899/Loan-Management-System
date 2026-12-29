---
description: Phase 7 - configurable loan products with interest methods, frequencies, fees, and caps; exact schedule generation in centavos; quotes; and Truth in Lending disclosure acceptance
argument-hint: "[extra instructions]"
---
# Phase 7: loan products and schedules

Additional instructions from the user: ${@:-none}

## Goal

Each lender defines its own loan products. A borrower or an officer picks a product, sees an exact
quote and schedule, accepts the disclosure statement, and submits. On disbursement the schedule
becomes real installments that phase 8 collects against.

## Prerequisites

Phases 5 and 6 are done. Load the `loan-math` skill and follow it exactly. Load the
`secure-endpoint` skill for every route.

## Step 1: money migration to centavos

- Convert the money fields to integer centavos:
  - Loan: `amount` to `principalCentavos`, `monthlyPayment` to `installmentCentavos`,
    `employmentInfo.monthlyIncome` to `monthlyIncomeCentavos`.
  - Customer: `employment.monthlyIncome` and `employment.otherIncomeAmount` to their `Centavos`
    equivalents.
- The API accepts and returns centavos. On the client, add `parsePesosToCentavos(input)`, which
  parses the decimal string exactly (split on the decimal point, with no float multiplication),
  and `formatCentavos(value)`. Convert only at the form boundary.
- Add `server/scripts/migrate-money-to-centavos.js`: dry run, idempotent, and a report of counts
  and totals before and after. The totals must match to the centavo.
- Store interest as `rate` (a decimal string) plus `ratePeriod` (`monthly` or `annual`). Existing
  `interestRate` values are annual (Loan.js pre-save hook), so migrate them with
  `ratePeriod: 'annual'`.

## Step 2: the LoanProduct model (per organization)

- `name`, `code` (unique per organization), `description`, `loanType`, `isActive`.
- `interestMethod`: `diminishing`, `flat`, or `interest_only`. Allowed values come from
  `features.interestMethods`.
- `rate` and `ratePeriod`, plus `dayCountBasis` (365 or 360).
- `frequency`: `daily`, `weekly`, `semi_monthly`, or `monthly`. Allowed values come from
  `features.frequencies`.
- Limits: `minPrincipalCentavos`, `maxPrincipalCentavos`, `minTerm`, `maxTerm` (in installments).
- `fees[]`: `{ name, kind: 'percent' | 'fixed', value, basis: 'principal', timing: 'deducted' |
  'added' | 'upfront' }`. Requires `features.feesPenalties`.
- `penalty`: `{ kind: 'percent_per_month' | 'flat_per_installment', value, graceDays,
  capCentavos?, capPercentOfInstallment? }`. Phase 8 uses it.
- `allocationOrder`: default penalties, fees, interest, principal.
- `prepaymentRule`: `reduce_term` or `reduce_installment`.
- `skipNonBusinessDays` (boolean, with a holiday list kept in organization data).
- `requiresVerifiedKyc` (default true) and `maxActiveLoansPerBorrower`.
- `caps`: `{ maxNominalMonthlyRate, maxEffectiveMonthlyRate, maxPenaltyMonthlyRate,
  maxTotalCostPercentOfPrincipal }`. Each is nullable and defaults to the organization settings.
  Show this note in the settings UI: "Set these to the current SEC and BSP limits that apply to you."
- The plan limit `limits.loanProducts` applies when a product is created.

## Step 3: the schedule service

Write pure functions in `server/services/schedule.js`, with no database access:

- `buildSchedule({ principalCentavos, method, rate, ratePeriod, frequency, termCount, startDate,
  fees, timezone, holidays, dayCountBasis })` returns `{ installments: [{ seq, dueDate,
  principalCentavos, interestCentavos, feeCentavos, totalCentavos, balanceAfterCentavos }],
  totals, netProceedsCentavos, financeChargeCentavos, eirMonthly, eirAnnual }`.
- Use decimal.js and date-fns-tz. Apply the rounding, residual, and due-date rules from the
  loan-math skill. Compute the EIR by IRR.
- `checkCaps(quote, caps)` returns the violations, each with the cap that was exceeded.

## Step 4: loans use products

- An application stores `product` and a `terms` snapshot. A quote is recomputed at submission.
- At approval, the approver may adjust the principal, the term, or the rate within the product
  ranges. Each adjustment is recorded in `statusHistory` with before and after values, and the
  borrower must accept the new disclosure. After approval the terms are frozen.
- At disbursement, record the method, the reference, and the date. Generate the schedule from the
  disbursement date, and persist the installments in an `Installment` collection with these
  fields: `organization`, `loan`, `borrower`, `seq`, `dueDate`, `principalDueCentavos`,
  `interestDueCentavos`, `feeDueCentavos`, `penaltyDueCentavos` (0 for now), the matching paid
  fields, `status` (`pending`, `partially_paid`, `paid`, `overdue`, or `waived`), and `paidAt`.
  Indexes: unique on `loan` with `seq`, and `organization` with `dueDate` and `status`. The loan
  status becomes `active`.
- Legacy loans: the migration creates a "Legacy" product per organization (diminishing, annual
  rate, monthly) and generates schedules for loans that were already disbursed, starting from
  `disbursedAt`. It reports every loan it could not reconcile.

## Step 5: quote and disclosure

- `POST /api/loans/quote` with `{ productId, principalCentavos, termCount, startDate? }` returns
  the schedule preview, the cap check, and the disclosure figures. Borrowers may quote only their
  own organization's active products.
- `GET /api/loans/:id/disclosure` returns structured data:
  - the lender's name, address, and SEC registration and certificate of authority numbers;
  - the borrower;
  - the principal, the itemized finance charges, the net proceeds, and the total payable;
  - the EIR, the schedule, the penalty terms, and the prepayment terms.
- `POST /api/loans/:id/accept-disclosure` records `{ acceptedAt, acceptedBy, ip, userAgent,
  disclosureHash }`, where the hash is the SHA-256 of the canonical JSON. When staff assist a
  borrower in person, it records `acceptedVia: 'in_person'`, the staff user, and a paper reference.
- Submission requires an accepted disclosure whose hash matches the current quote. A quote above a
  cap returns 422, and approval checks the caps again.

## UI

- **Settings > Loan products**: a list, a create and edit form with validation, and a sample
  calculator that previews a schedule for an example amount. Options the plan does not include are
  disabled, with a short note naming the plan that has them.
- **Application wizard**:
  1. Choose the product.
  2. Enter the amount and term, with a live quote (debounced, cancellable).
  3. Confirm employment and income, prefilled from the customer profile.
  4. Review the disclosure.
  5. Accept and submit.

  Staff applying for a borrower start with the borrower picker from BUG-12.
- **LoanDetail**: a Schedule tab with due dates, components, and status. A print view of the
  disclosure (PDF comes in phase 11).
- **Borrower view**: the schedule and the next due amount and date.

## Tests

- The golden values from the loan-math skill, for diminishing, flat, and zero-rate loans.
- Property tests over random principals, rates, terms, and frequencies: the sum of principal parts
  equals the principal, the final balance is 0, and no component is negative.
- Month-end clamping, leap years, and skipping non-business days.
- The cap checker.
- Snapshot immutability: editing a product after approval changes nothing on the loan.
- Disclosure: submission fails without acceptance and fails when the quote changed; in-person
  acceptance works.
- Plan gating of methods, frequencies, fees, and the product count.
- The money migration totals match.
- Tenant isolation for products and quotes.

## When you finish

Follow the Definition of Done in AGENTS.md, update row 7 of `.pi/ROADMAP.md`, and document the
centavos API contract and the product settings in the README.
