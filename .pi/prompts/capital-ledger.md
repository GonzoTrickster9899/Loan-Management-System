---
description: Phase 9 - capital tracking for lenders with a double-entry ledger, cash, bank, and e-wallet accounts, owner and investor funds, automatic postings, disbursement guards, reconciliation, period close, and capital dashboards
argument-hint: "[extra instructions]"
---
# Phase 9: capital ledger

Additional instructions from the user: ${@:-none}

## Goal

This is the core reason lenders will pay for LoanVault. At any moment the owner can answer:

- How much capital have I (and my investors) put in?
- How much of it is lent out right now, and how much cash is available, in which account?
- How much interest, fee, and penalty income have I collected this month?
- What did I lose to write-offs?
- What does each investor's fund look like?

All figures come from one double-entry ledger, so they always reconcile.

## Prerequisites

Phases 7 and 8 are done: disbursement and repayment flows exist and call the ledger interface.
Load the `loan-math` and `secure-endpoint` skills. Every posting runs inside the caller's MongoDB
transaction.

## Accounting basis

Start on a cash basis: interest, fee, and penalty income is recognized when it is collected. That
is simpler and common for small lenders. Keep `organization.settings.accountingBasis = 'cash'`, so
that accrual accounting can be added later without changing the data model.

## Chart of accounts (seeded per organization, system accounts locked)

| Code | Name | Type |
|------|------|------|
| 1000 | Cash on hand | asset (cash) |
| 1010 | Bank accounts (one sub-account per bank account) | asset (bank) |
| 1020 | E-wallets (GCash, Maya, and others, one sub-account each) | asset (ewallet) |
| 1030 | Receivable from payment gateway (clearing, phase 12) | asset |
| 1100 | Loans receivable, principal | asset |
| 2000 | Borrower credits and advances | liability |
| 2100 | Investor loans payable (funds of type investor_loan) | liability |
| 3000 | Owner's capital | equity |
| 3050 | Investor equity (funds of type investor_equity) | equity |
| 3100 | Owner's drawings | equity |
| 3200 | Retained earnings | equity |
| 3900 | Opening balance equity | equity |
| 4000 | Interest income | income |
| 4100 | Fee income | income |
| 4200 | Penalty income | income |
| 4300 | Recoveries on written-off loans | income |
| 5000 | Credit losses (write-offs) | expense |
| 5100 | Operating expenses (user sub-accounts allowed) | expense |
| 5200 | Bank, e-wallet, and gateway charges | expense |

The plan gates the chart: Starter has one cash account plus owner's capital; Growth adds multiple
cash, bank, and e-wallet accounts; Business adds funds, investor accounts, and period close;
Enterprise adds custom accounts.

## Models

- **LedgerAccount**
  - `organization`, `code` (unique per organization), `name`, `type`, `subtype`, `isSystem`,
    `isActive`, `parent`.
  - `details` for cash, bank, and e-wallet accounts: institution, the last 4 digits of the account
    number, and the account holder.
- **JournalEntry** (immutable)
  - `organization`, `number` (a counter), `businessDate` (the local day in Asia/Manila), `memo`.
  - `source { type, id }`. Types: `capital_injection`, `withdrawal`, `transfer`, `disbursement`,
    `repayment`, `repayment_reversal`, `write_off`, `recovery`, `expense`, `opening_balance`,
    `adjustment`, `reversal`.
  - `lines[]`: `{ account, debitCentavos, creditCentavos, fund?, loan?, borrower? }`.
  - `postedBy`, `postedAt`, `reversalOf`, `reversedBy`.
  - Validation: at least 2 lines; each line has exactly one side, a positive integer; total debits
    equal total credits. Model hooks reject updates (except setting `reversedBy`) and deletes.
- **Fund**
  - `organization`, `name`.
  - `type`: `owner_equity`, `investor_equity`, or `investor_loan`.
  - `investorUser` (an investor membership, optional), `equityOrLiabilityAccount`, `termsNote`,
    `status`.
- **Loan**: add `fund` (required when the organization uses funds) and `disbursementAccount`.
- **Reconciliation**: `account`, `asOfDate`, `statementBalanceCentavos`, `ledgerBalanceCentavos`,
  `varianceCentavos`, `notes`, `adjustmentEntry`, `performedBy`.

## Posting rules (`server/services/ledger.js`)

In the table, Dr means debit and Cr means credit.

| Event | Entry |
|-------|-------|
| Capital injection | Dr destination cash, bank, or e-wallet; Cr owner's capital, or the fund's equity or liability account |
| Owner withdrawal | Dr owner's drawings (or the fund account); Cr source cash |
| Transfer between cash accounts | Dr destination; Cr source; Dr charges and Cr source for any fee |
| Disbursement | Dr loans receivable (principal); Cr source cash (net proceeds); Cr fee income (deducted fees). Tag the lines with loan, borrower, and fund. |
| Repayment | Dr cash (or gateway clearing); Cr loans receivable (principal part); Cr interest income; Cr fee income; Cr penalty income; Cr borrower credits (advance) |
| Repayment reversal | The exact mirror of the original entry, linked to it |
| Penalty waiver | No entry on a cash basis, because income was never recognized. Record it in the audit log only. |
| Write-off | Dr credit losses; Cr loans receivable (outstanding principal) |
| Recovery after write-off | Dr cash; Cr recoveries |
| Expense | Dr operating expense or charges; Cr cash |
| Opening balances (onboarding and migration) | Dr each cash account, and loans receivable per open loan; Cr opening balance equity |

Replace the phase 8 no-op `ledger.recordRepayment` and `ledger.recordReversal`, and add
`ledger.recordDisbursement` and `ledger.recordWriteOff`, all inside the caller's transaction.

## Guards

- **Available cash**: a disbursement or withdrawal cannot exceed the ledger balance of the source
  account. An override needs `ledger.override` (owner only) and a reason, and is logged.
- **Fund capacity**: a fund's capital available to lend equals contributions, minus withdrawals,
  minus principal disbursed, plus principal repaid, minus principal written off. A disbursement
  tagged to a fund cannot exceed it. Income attributable to the fund is reported separately and is
  not automatically reinvested; the owner posts a reinvestment entry if they want to.
- **Period close**: setting `ledgerLockedThrough` (needs `ledger.close`). An entry dated on or
  before that date is rejected, including backdated payments. Reopening needs the owner and a
  reason.
- Payments and disbursements in phase 8 respect the period lock.

## Capital dashboard and reports

Show figures as of a date, or for a period. Each figure shows its definition in a tooltip or a
footnote.

- **Capital contributed**: owner and per fund, net of withdrawals.
- **Cash available**: per account and in total, from the ledger.
- **Capital deployed**: outstanding principal, from loans receivable.
- **Utilization**: deployed divided by the sum of deployed and cash available.
- **Income for the period**: interest, fees, penalties, and recoveries; minus credit losses and
  expenses; equals net income.
- **Portfolio yield** (annualized): income for the period divided by the average outstanding
  principal, annualized.
- **Collections this month**: collected against what installments said was due (phase 8 data).
- **PAR30**: from phase 8 delinquency, using the same definition as phase 11.
- Trial balance, general ledger per account with a running balance, a simple income statement,
  and a simple balance sheet.
- **Fund statement** for each fund for a period: opening capital, contributions, withdrawals,
  principal deployed and repaid, attributable income, losses, and closing capital available.
- **Investor portal** (requires `features.investorPortal`): users with an investor membership see
  only their own fund statement and its loan list. Borrower names are masked unless the
  organization setting allows showing them.

## UI

- **Capital** section in the nav (permissions `ledger.view` and `ledger.post`).
- **Accounts page**: balances, add a bank or e-wallet account (plan-gated), transfer between
  accounts, and record a capital injection or withdrawal.
- **Funds page**: create a fund, record contributions and withdrawals, and open the fund statement.
- **Journal page**: a filterable list, entry detail, reverse with a reason, and manual adjustments
  (permission plus a reason).
- **Reconciliation page**: enter a statement balance, see the variance, and post an adjustment.
- **Period close page**.
- **Disbursement dialog** in LoanDetail: choose the source account and the fund, and show the
  available balance before confirming.
- **Onboarding checklist** step: "Add your starting capital" (opening balances).

## Migration

Add `server/scripts/ledger-opening-balances.js`. For each organization, it posts an opening entry
for the outstanding principal of every active loan (from phase 8 balances), and prompts the owner
to enter the cash account balances in the UI. It is idempotent: it runs once per organization and
refuses to run again unless given `--force` together with a reversal of the previous run.

## Tests

- Every posting rule produces balanced lines. A property test generates random business events
  (injections, disbursements, repayments, reversals, write-offs, expenses), then checks that the
  trial balance totals zero, that the cash balances equal the events replayed by hand, and that
  loans receivable equals the sum of outstanding principal.
- Journal entries cannot be changed. A reversal mirrors the original.
- The available-cash and fund-capacity guards. The period lock blocks backdated entries.
- The fund statement matches a hand-computed fixture.
- Investor portal scoping: an investor sees only their own fund. Plan gating of the accounts,
  funds, and period close features. Tenant isolation on every route.

## When you finish

Follow the Definition of Done in AGENTS.md, update row 9 of `.pi/ROADMAP.md`, and add a
"Capital and accounting" section to the README that explains the accounting basis and the
definition of each dashboard figure.
