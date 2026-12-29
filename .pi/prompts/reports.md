---
description: Phase 11 - portfolio, delinquency, collections, income, fund, and borrower reports with precise definitions, role dashboards with accessible charts, and CSV, XLSX, and PDF exports gated by plan
argument-hint: "[report keys to limit scope, or extra instructions]"
---
# Phase 11: reports, dashboards, and exports

Scope requested: ${@:-all reports below}

## Goal

Lenders can trust the numbers and take them elsewhere. Every report states its definition. Every
figure can be traced to loans, installments, payments, or journal entries. Exports serve
accountants, investors, and regulators.

## Prerequisites

Phases 8 and 9 are done (phase 10 only for scheduled reports). Load the `loan-math` and
`secure-endpoint` skills. Read `.pi/ROADMAP.md` for the plan gating.

## Report catalog

Each report has a key, a description, its parameters (`asOf`, or `from` and `to`, plus filters for
product, officer, collector, and fund), and a definitions block that appears in the UI and in every
export.

| Key | Content and definition |
|-----|------------------------|
| `portfolio-summary` | Active loans, outstanding principal, interest and fees due, penalties due, borrowers, average loan size, weighted average rate (state the rate period), as of a date |
| `aging` | Loans and outstanding principal by days past due of the oldest unpaid installment: Current, 1-30, 31-60, 61-90, 91-180, over 180 |
| `par` | PAR1, PAR30, PAR60, PAR90. PARn = outstanding principal of loans more than n days past due, divided by total outstanding principal, as of a date |
| `collections` | Amount due in the period (installments due), collected against those dues, collection efficiency = collected on dues divided by due; arrears collected and prepayments shown separately; collections by method and by collector |
| `disbursements` | Count, principal, net proceeds, and deducted fees, by product, officer, and fund |
| `income-statement` | From the ledger: interest, fee, and penalty income, recoveries, credit losses, expenses, net income; compared with the previous period |
| `balance-sheet` | From the ledger, as of a date |
| `cash-position` | Ledger balance per cash, bank, and e-wallet account |
| `fund-statement` | Per fund, as defined in phase 9 |
| `officer-performance` | Applications processed, approval rate, median days from submission to approval, PAR30 of the loans they processed |
| `borrower-statement` | One borrower and loan: terms, schedule, payments with allocation, balance |
| `write-offs` | Write-offs and recoveries for the period |
| `kyc-queue` | Profiles pending review, with how long each has waited |
| `audit-export` | Activity log for a period (admin only) |

Write a short note for the boundary cases in each definition, for example: a loan exactly 30 days
past due is in 1-30, not in 31-60.

## Implementation

- `server/services/reports/<key>.js`: aggregation pipelines scoped by organization (the plugin from
  phase 5 plus an explicit `$match`), with indexes for organization and status, organization and
  `dueDate`, organization and `receivedAt`, and organization and `businessDate`.
- `GET /api/reports/:key` returns `{ key, params, columns, rows, totals, definitions,
  generatedAt }`. Detailed reports accept at most 366 days per request. Cache each result for 5
  minutes per organization, report, and parameter set.
- **Snapshots**: a nightly `PortfolioSnapshot` per organization (the key figures as of that night)
  feeds the trend charts without recomputing history.
- **Large exports** run as background jobs. The file goes to object storage (phase 4), the user
  gets an in-app notification with a signed link valid for 24 hours, and the file is deleted after
  7 days.

## Exports

- **CSV** (all plans): UTF-8 with a byte-order mark so Excel opens it correctly, and protection
  against formula injection (prefix cells that start with `=`, `+`, `-`, `@`, a tab, or a carriage
  return with an apostrophe). Stream large files.
- **XLSX** (`features.exportXlsx`): exceljs. Use real number cells formatted as PHP, a definitions
  sheet, and frozen header rows.
- **PDF** (`features.exportPdf`): pdfmake, so no headless browser is needed. Produce:
  - borrower statements, receipts, and the disclosure statement from phase 7;
  - a loan agreement template (organization-editable text with merge fields; add the note "Have
    your counsel review this template");
  - the income statement and fund statements.

  Each PDF shows the organization name, address, and SEC numbers, the generation time, and page
  numbers.
- Every export writes EXPORT_GENERATED to the audit log, with the report key and parameters,
  because exports contain personal data.

## Dashboards (role-aware)

| Role | Shows |
|------|-------|
| Owner | Capital summary (phase 9), income this month, PAR30 trend, cash by account |
| Manager | Approvals waiting, pipeline by status, PAR by product, collections efficiency |
| Loan officer | My applications by status, my pending KYC reviews, my portfolio PAR |
| Collector | Today's route totals, collected so far today, remittance status |
| Cashier | Disbursements waiting, cash position, unconfirmed remittances |
| Borrower | Next due amount and date, balance, recent payments |

Charts use Recharts, which is already a dependency:

- A line chart for the outstanding principal trend (from snapshots).
- A grouped bar chart of due against collected per week.
- A stacked bar chart of the aging buckets.
- No pie chart with more than 4 slices, and no 3D charts.

Every chart has a text title, labeled axes with units (PHP, percent), a table view toggle for
accessibility, a palette that works for color-blind users and in both themes (`loanlight` and
`loandark`), and an empty state that explains what will appear. Use static class maps for colors
(BUG-19). Keep the KPI tiles plain: a number, a label, and a comparison with the previous period.

## Plan gating

Follow the ROADMAP:

- Starter: dashboard and CSV.
- Growth: adds aging, PAR, and XLSX.
- Business: adds PDF statements, the income statement, and officer performance.
- Enterprise: adds scheduled reports emailed through phase 10.

A gated report shows its title and definition, with a note naming the plan that includes it.

## Tests

- Fixture portfolios with expected values computed by hand, for each report: aging boundaries
  (DPD 30 compared with 31), PAR division by zero (no loans), and collection efficiency with
  partial payments and prepayments.
- The income statement equals the trial balance movements.
- CSV formula-injection escaping. XLSX number formats.
- PDF generation smoke test: the file is produced, the text contains the organization name, and no
  pictographic characters appear.
- Plan gating, tenant isolation, and the date-range cap.
- Asia/Manila boundaries for `asOf`.

## When you finish

Follow the Definition of Done in AGENTS.md, update row 11 of `.pi/ROADMAP.md`, and add a "Reports
and definitions" section to the README that lists every definition.
