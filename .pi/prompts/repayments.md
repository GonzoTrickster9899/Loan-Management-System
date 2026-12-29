---
description: Phase 8 - repayments with immutable payment records, exact allocation, penalties and delinquency, write-offs, collector routes and remittance, receipts, and the borrower payment view
argument-hint: "[extra instructions]"
---
# Phase 8: repayments, penalties, and collections

Additional instructions from the user: ${@:-none}

## Goal

Lenders record every payment exactly once and see each loan's true balance, its days past due, and
what is due today. Collectors work from a daily list and hand in their cash at the end of the day.
Borrowers see their schedule and their receipts.

## Prerequisites

Phase 7 is done: installments exist and money is in centavos. Load the `loan-math` and
`secure-endpoint` skills. Multi-document writes use MongoDB transactions, which need the replica
set from phase 0.

## Models

- **Payment** (immutable)
  - `organization`, `loan`, `borrower`, `amountCentavos` (above 0).
  - `method`: `cash`, `bank_transfer`, `gcash`, `maya`, `check`, `online_gateway`, or `other`.
  - `referenceNumber`, `receivedAt`, `receivedBy`, `collector`.
  - `allocation`: `{ penaltyCentavos, feeCentavos, interestCentavos, principalCentavos,
    advanceCentavos, perInstallment: [{ installment, penalty, fee, interest, principal }] }`.
  - `receiptNumber`: a counter per organization, with a prefix set in organization settings.
  - `idempotencyKey`: unique per organization. The client generates one per submission.
  - `type`: `payment` or `reversal`. `reversalOf`, `reversedBy`.
  - Model hooks reject any update except setting `reversedBy` on the original, and reject every
    delete.
- **Loan balance fields** (denormalized, always recomputable from installments and payments):
  `outstandingPrincipalCentavos`, `interestDueCentavos`, `penaltyDueCentavos`, `feesDueCentavos`,
  `totalPaidCentavos`, `advanceBalanceCentavos`, `nextDueDate`, `daysPastDue`, `lastPaymentAt`.
- **PenaltyAccrual**: `installment`, `date` (the local day), `amountCentavos`. Unique on
  `installment` with `date`.
- **CollectorRemittance**: `organization`, `collector`, `businessDate`, `expectedCashCentavos`
  (the sum of cash payments that collector received), `remittedCentavos`, `receivedBy`
  (a cashier), `varianceCentavos`, `notes`, and `status` (`open` or `confirmed`).
- **Customer**: add `assignedCollector`.
- Loan statuses: add `written_off`. Delinquency is measured by `daysPastDue`, not by a status.
  Set `defaulted` after the organization setting `defaultAfterDays` (default 90).

## Posting service (`server/services/payments.js`)

`postPayment(ctx, input)` runs in one transaction:

1. Load the loan in the tenant scope. Check that it is `active` or past due and that the caller has
   `payments.post`.
2. If the idempotency key already exists, return the existing payment with 200. Do not post it
   again.
3. Allocate across installments, oldest unpaid first, in the product's `allocationOrder`. The
   allocations sum exactly to the amount.
4. Handle any excess according to the product: apply it as an advance to the next installments,
   or prepay principal using `prepaymentRule` (`reduce_term` takes it off the last installments;
   `reduce_installment` recomputes the remaining schedule with the schedule service). Reject an
   amount above the payoff amount with a clear message, unless organization settings allow a
   borrower credit.
5. Update the installments, the loan balances, and the status. The loan becomes `closed`, with
   `closedAt`, when nothing is left due.
6. Call `ledger.recordRepayment(payment)`. Until phase 9 exists, this is an interface whose default
   implementation does nothing.
7. Write PAYMENT_POSTED to the audit log, and emit the domain event `payment.posted` for phase 10.

Use optimistic concurrency on the loan (a version check), so two simultaneous postings cannot
allocate the same installment twice. On a version conflict, retry once, then return 409.

**Reversal**: `reversePayment(ctx, paymentId, reason)` needs `payments.reverse` and a reason. It
creates a payment of type `reversal` with the negated allocation, restores the installments and
balances exactly, links the two records, and calls the ledger reversal. A reversed payment cannot
be reversed again.

**Payoff quote**: `GET /api/loans/:id/payoff?date=` returns the outstanding principal, the interest
due through that date under the product rule, penalties, fees, and the total. Rebate rules for
early payoff of flat-rate loans stay in the backlog. Say so in the API documentation.

## Penalties and delinquency (daily job)

Run at 00:30 Asia/Manila per organization, with a lock so that only one instance runs. Phase 0
provides BullMQ. On Vercel, use a cron-triggered endpoint protected by a secret.

- Mark installments `overdue` once `dueDate` plus the grace days has passed.
- Accrue penalties according to the product rule, at most once per installment per day, and never
  above the cap.
- Recompute `daysPastDue` from the oldest unpaid installment, and the loan's PAR bucket.
- Apply `defaulted` after `defaultAfterDays`.
- Safe to rerun: running it twice for the same date changes nothing the second time.

## Waivers and write-offs

- `POST /api/installments/:id/waive-penalty { amountCentavos, reason }` needs `penalties.waive`
  (add it to the permission map for owner, admin, and manager). The amount cannot exceed the
  outstanding penalty. It is logged.
- `POST /api/loans/:id/write-off { reason }` needs `loans.write_off` (owner and admin). When the
  organization requires a second approver, it takes a second person to approve it. The status
  becomes `written_off`, and the phase 9 ledger entry is posted. Payments received later on a
  written-off loan count as recoveries.

## Collections

- **Collector "Today" page** (mobile-first, large touch targets): installments due today and
  overdue for the borrowers assigned to that collector, with the amount due, the borrower's phone
  number, and an address hint. Quick payment entry generates the idempotency key on the client.
- **End of day**: the collector opens a remittance for the day, and a cashier confirms the amount
  received. Any variance is recorded with notes and shown on the cashier's dashboard.

## Receipts

`GET /api/payments/:id/receipt` returns structured data: organization name, address, SEC numbers,
receipt number, borrower, loan number, amount in figures and in words, allocation, method,
reference, and the staff member who received it. The client shows a print view using print CSS.
Never use `document.write`. PDF comes in phase 11. Add this note to the settings UI: "Confirm with
your accountant whether this receipt meets BIR requirements, or whether you must also issue an
official receipt."

## Borrower view

The borrower sees the next due amount and date, the full schedule with the status of each
installment, the payment history, and the receipts. All amounts come from the server.

## UI for staff

- LoanDetail: a Payments tab (post a payment, reverse with a reason, see the allocation of each
  payment), a payoff quote, and the delinquency summary.
- A "Due today" list for officers and managers, with filters for collector, product, and days
  overdue.

## Tests

- Allocation: a partial payment, an exact payment, a payment covering several installments,
  penalties first, an advance, and rejection of an overpayment.
- Property test: random sequences of payments and reversals never produce negative components, and
  the balances always equal a full recomputation from the records.
- Idempotency: the same key returns the same payment, with no second allocation.
- Concurrency: two parallel postings never allocate the same amount twice.
- A reversal restores the state exactly.
- The penalty job is idempotent and respects grace days and caps. Days past due are correct across
  the Asia/Manila midnight boundary.
- A loan closes on the final payment. A write-off needs the permission and the second approval
  when that is required.
- Remittance variance. Tenant isolation on every route.

## When you finish

Follow the Definition of Done in AGENTS.md, update row 8 of `.pi/ROADMAP.md`, and document the
payment, reversal, and penalty rules in the README.
