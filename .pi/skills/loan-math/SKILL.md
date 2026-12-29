---
name: loan-math
description: Rules and reference formulas for money, interest, amortization schedules, payment allocation, penalties, and rounding in LoanVault. Use when writing or reviewing code that computes or stores loan amounts, interest rates, schedules, installments, payments, balances, fees, penalties, or currency display.
---

# Loan math rules for LoanVault

## Current state (before the money migration)

- `Loan.amount`, `Loan.monthlyPayment`, and the income fields are JavaScript `Number` values in pesos.
- `Loan.interestRate` is treated as an annual percent by the pre-save hook in
  `server/models/Loan.js` (`r = interestRate / 100 / 12`), and LoanDetail shows it as "APR".
  The application form (`client/src/pages/LoanCreate.jsx`) labels its estimate "15% Monthly"
  but computes 15% per year. That mismatch is BUG-06.
- When `interestRate` is 0, the pre-save hook skips the calculation and `monthlyPayment` stays 0.
  That is BUG-05.

## Target rules (all new code)

1. **Representation.** Store and transmit money as integer centavos in fields suffixed
   `Centavos` (for example `principalCentavos`). Convert to pesos only for display, using
   `formatCurrency(centavos / 100)` or a `formatCentavos` helper.
2. **Arithmetic.** Use `decimal.js` (or integer math) for rate calculations. Never add or
   multiply peso floats directly.
3. **Rounding.** Round half up to the centavo once per installment component. The final
   installment absorbs the residual, so the sum of principal parts equals the principal exactly
   and the closing balance is exactly 0.
4. **Rates carry their period.** Store `rate` (decimal string or basis points) together with
   `ratePeriod: 'monthly' | 'annual'`. A rate field without a period is a bug. Show the period
   in every label ("3% per month", "24% per year").
5. **Product snapshot.** On approval, copy the product terms (method, rate, period, frequency,
   fees, penalty rules) onto the loan. Later product edits must not change existing loans.
6. **Regulatory caps are configuration.** Interest, fee, and penalty caps (for example the SEC
   and BSP ceilings for small-value, short-term loans) differ by product and change over time.
   Read them from organization or product settings. Never hardcode them. Validate quotes
   against the configured cap and refuse to approve loans above it.

## Interest methods

Let `P` be the principal, `n` the number of installments, and `r` the periodic rate.

| Method | Installment | Interest per period |
|--------|-------------|---------------------|
| Diminishing balance (amortized) | `P * r / (1 - (1 + r)^-n)` | `balance * r` |
| Flat (add-on) | `(P + P * monthlyRate * termMonths) / n` | Total interest split evenly, or by the product's earning rule |
| Zero rate | `P / n` | 0 |

Periodic rate from an annual rate: monthly `annual / 12`, semi-monthly `annual / 24`,
weekly `annual / 52`, daily `annual / 365` (or 360 if the product says so).
A flat monthly rate with weekly collection computes total interest on the months in the term,
then divides it over the number of weekly installments.

**Effective interest rate (EIR).** Compute the internal rate of return of the borrower cash flows
(net proceeds out, installments in) with Newton-Raphson, starting at 0.05 and capped at 100
iterations. Show it on the disclosure statement required by the Truth in Lending Act.

## Due dates

- Anchor the schedule on the disbursement date, in timezone `Asia/Manila`.
- Monthly: add calendar months and clamp to the end of the month (Jan 31 then Feb 28 or 29).
- Weekly / semi-monthly / daily: add fixed intervals. Semi-monthly uses the 15th and the
  end of the month when the product says so.
- Optional product setting: move due dates that fall on Sundays or holidays to the next
  business day. Keep the holiday list in data, not code.

## Payment allocation

The default order is configurable per product: penalties, then fees, then interest due, then
principal due, then advance principal. Apply allocations to the oldest unpaid installment first.
For every posting:

- The allocations sum exactly to the payment amount.
- No component goes negative.
- An overpayment beyond the payoff amount is rejected, or recorded as a borrower credit if the
  organization allows it. Never drop it silently.

## Penalties

A penalty rule is a rate (percent of the overdue amount, per month, prorated daily) or a flat fee,
plus grace days and an optional cap. Accrue penalties at most once per day per installment
(idempotent daily job). Store each accrual so that a reversal or a waiver can be audited.

## Reference values for tests

All values are in pesos. These were computed with half-up rounding per installment, with the
residual absorbed by the last installment.

- Diminishing: P = 100,000.00, 24% per year (2% per month), 12 monthly installments.
  - Installment: 9,455.96.
  - First installment: interest 2,000.00, principal 7,455.96, balance after 92,544.04.
  - Last installment: 9,455.97 (interest 185.41, principal 9,270.56), balance after 0.00.
  - Total interest: 13,471.53.
- Flat: P = 10,000.00, 3% per month flat, 6 monthly installments.
  - Total payable: 11,800.00.
  - Installments: 1,966.67 five times, then 1,966.65.
  - EIR: about 4.94% per month.
- Zero rate: P = 10,000.00, 3 installments: 3,333.33, 3,333.33, 3,333.34.

## Tests to write for any schedule or posting code

- The golden values above.
- Property tests over random principal, rate, and term values: the sum of principal parts equals
  the principal, the final balance equals 0, and no component is negative.
- Allocation: the sum of allocations equals the payment, applied oldest first, and the result is
  the same if the same payment is posted twice with the same idempotency key.
- Month-end clamping, leap years, and timezone (a payment at 23:30 Asia/Manila belongs to that
  local day).
