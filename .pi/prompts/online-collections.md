---
description: Phase 12 - borrowers pay online with GCash, Maya, cards, or banks through each lender's own PayMongo or Xendit account, with verified webhooks, exact posting, ledger clearing, and settlement reconciliation
argument-hint: "[provider: paymongo|xendit]"
---
# Phase 12: online collections

Provider requested: ${1:-ask the user which provider their lenders use; build the adapter interface and implement one provider}

## Goal

A borrower opens the borrower portal, taps "Pay now", pays with GCash, Maya, a card, online
banking, or over the counter, and the payment posts to the loan automatically and exactly once.
The money settles into the lender's own merchant account. LoanVault never holds borrower funds.
This feature is in the Business plan and above (`features.onlineCollections`).

## Prerequisites

Phases 6, 8, and 9 are done, and phase 10 is optional, for receipts. Load the `secure-endpoint`
and `loan-math` skills. Before you write provider code, read the provider's current API
documentation for checkout sessions or payment links, supported methods, webhook events and
signature verification, refunds, settlement reports, and test mode. Do not rely on memory.

Add this note to the README: "LoanVault connects to each lender's own merchant account and never
receives borrower funds. Confirm the regulatory position with counsel before launch."

## Connecting a merchant account

- **PaymentGatewayConnection**
  - `organization`, `provider`, `mode` (`test` or `live`), `status`, `connectedBy`, `connectedAt`.
  - Keys encrypted at rest: `secretKeyEncrypted`, `webhookSecretEncrypted`, and `publicKey`.
  - `enabledMethods[]`, and `convenienceFeePolicy`: `absorb`, or `pass_to_borrower` with a fixed or
    percent amount.
- **Encryption**: AES-256-GCM, or libsodium secretbox, with a master key from the
  `GATEWAY_KEYS_MASTER_KEY` env setting (32 bytes, base64). Store a key id so the master key can be
  rotated. Never return a secret to the client; show only its last 4 characters. Validate the keys
  by calling a harmless provider endpoint when connecting.
- **Settings > Online payments** (owner only): connect, test the connection, choose the methods,
  set the fee policy, and see the webhook URL to register with the provider.

## Paying

1. `POST /api/borrower/loans/:id/pay` with `{ amountCentavos }`. The minimum is the smaller of the
   next due amount and the payoff amount; the maximum is the payoff amount.
   - The server computes the amount, adds the convenience fee if it is passed to the borrower, and
     creates an **OnlinePaymentIntent** (`organization`, `loan`, `borrower`, `amountCentavos`,
     `feeCentavos`, `provider`, `providerRef`, `checkoutUrl`, `status`, `expiresAt`,
     `idempotencyKey`).
   - It creates the checkout with metadata `{ organizationId, loanId, intentId }` and returns the
     checkout URL.
   - Only borrowers can pay, only their own loans, and creating intents is rate limited.
2. The success and failure return pages only show "We are confirming your payment" and poll the
   intent status. A redirect never marks a payment as paid.
3. **Webhook**: `POST /api/webhooks/collections/:provider/:connectionId`.
   - Mount it with a raw body. Load the connection, verify the signature with that connection's
     webhook secret, reject events older than 5 minutes, and store a WebhookEvent that is unique on
     provider and event id.
   - On payment success, call `postPayment` from phase 8 with method `online_gateway`, reference set
     to the provider payment id, and idempotency key set to the provider payment id. Then mark the
     intent paid. All of this runs in one transaction.
   - The ledger debits account 1030 (receivable from payment gateway), not cash. A fee the borrower
     paid is recorded as a liability or as income, according to the policy. Document which one.
   - Notify the borrower with a receipt (phase 10) and notify staff in-app.
4. Expired or failed intents are marked as such. Nothing is posted.

## Refunds and disputes

- A staff member with `payments.reverse` can request a refund through the provider. A refund that
  the provider confirms creates the phase 8 reversal and the ledger reversal.
- A card chargeback event creates a reversal, flags the loan, and notifies the owner.

## Settlement and reconciliation

- Import the provider's settlement or payout data, through the API if available, otherwise by CSV
  upload. Match it to the posted payments.
- When a payout lands, post: Dr bank, Cr gateway clearing (1030), and Dr gateway charges, Cr
  gateway clearing, for the provider fees.
- A reconciliation report lists matched items, payments not yet settled (older than the provider's
  normal settlement time), and settlement lines with no matching payment.

## Tests

- Webhook signature: valid, invalid, replayed (posts only once), stale, and with a connection id
  from another organization.
- Amount tampering: client-supplied totals are ignored.
- A success posts exactly once, even when the webhook arrives twice or arrives concurrently with
  the polling.
- Intent expiry. Refund reversal. Chargeback handling.
- Ledger entries for the gateway clearing account and for settlement. Reconciliation matching and
  the unmatched lists.
- Plan gating. Encrypted keys round-trip and are never returned in plain text. Tenant isolation.

## When you finish

Follow the Definition of Done in AGENTS.md, update row 12 of `.pi/ROADMAP.md`, and document the
setup for lenders (creating a merchant account, connecting it, registering the webhook) in the
README.
