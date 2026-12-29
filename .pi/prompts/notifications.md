---
description: Phase 10 - email, SMS, and in-app notifications with background jobs, payment reminders that respect fair-collection rules, SMS credits per plan, and a real notification center
argument-hint: "[SMS provider: semaphore|twilio, or extra instructions]"
---
# Phase 10: notifications and background jobs

Instructions from the user: ${@:-none; default SMS provider is Semaphore with Twilio as the fallback adapter}

## Goal

Borrowers get timely, respectful reminders before and after due dates. Staff get in-app
notifications for the work waiting on them. The bell in the top bar shows real unread items
(BUG-25 removed the fake dot). Each organization controls its message templates and sending
windows, and SMS usage is metered against the plan.

## Prerequisites

Phases 6 and 8 are done. Load the `secure-endpoint` skill. Read the compliance pointers in
`.pi/ROADMAP.md`, especially SEC MC No. 18 s. 2019 on unfair debt collection practices, and the
Data Privacy Act.

## Job infrastructure

- Use BullMQ on Redis, with queues `notifications`, `reminders`, and `maintenance`, and a separate
  worker process: `npm run worker`, in `server/worker.js`.
- Serverless cannot host the worker. Document two deployment options: run the worker on a
  persistent host (Render, Railway, or Fly.io), or use scheduled HTTP triggers (Vercel Cron) on
  secret-protected endpoints that enqueue the work, with sending still done by a worker.
- Retries: 3 attempts with exponential backoff, then a dead-letter list that admins can see. Every
  job is idempotent.

## Channels (adapters)

- **Email**: keep `sendEmail`, behind an adapter. `smtp` is the default, and Resend, Postmark, or
  Amazon SES can be added. Each provider needs bounce and complaint webhooks with verified
  signatures.
- **SMS**: a `semaphore` adapter, plus `twilio` as the fallback.
  - Read the provider's current API documentation before coding (sending, sender names, delivery
    reports). Do not rely on memory.
  - Each organization registers its own sender name. Until it is approved, use the platform's
    default sender name.
  - Count SMS segments correctly: 160 characters per segment in GSM-7, 70 in UCS-2. Templates must
    stay in GSM-7. Reject emoji and other characters outside GSM-7 when a template is saved; this
    is another reason for AGENTS.md rule 1.
- **In-app**: a `Notification` record (`user`, `organization`, `type`, `title`, `body`, `link`,
  `readAt`), served by `GET /api/notifications`, `POST /api/notifications/:id/read`, and
  `POST /api/notifications/read-all`.

## Models

- **NotificationTemplate**
  - `organization` (null for the system defaults), `key`, `channel`, `locale` (`en` or `fil`),
    `subject`, `body`, `isActive`, `updatedBy`.
  - Variables are written as `{{name}}`, and only an allowlist is accepted: `firstName`,
    `orgName`, `orgPhone`, `loanNumber`, `amountDue`, `dueDate`, `daysOverdue`, `receiptNumber`,
    `amountPaid`, `paymentLink`.
  - HTML email output escapes every variable (SEC-11).
- **MessageLog**
  - `organization`, `channel`, `templateKey`, `to` (shown masked in the UI), `loan`, `installment`.
  - `status`: `queued`, `sent`, `delivered`, `failed`, `blocked_quota`, `blocked_window`, or
    `opted_out`.
  - `providerMessageId`, `segments`, `error`, `createdAt`.
  - `dedupeKey`, unique per organization, for example `installment:<id>:overdue_7`.
- **NotificationPreference**: per borrower and channel, with consent flags and timestamps. Optional
  and promotional messages need opt-in. Required account and loan notices are always sent by at
  least one channel.

## Default templates (plain, short, compliant)

- **Before due**: "Hi {{firstName}}, this is {{orgName}}. Your payment of {{amountDue}} for loan
  {{loanNumber}} is due on {{dueDate}}. Questions? Call {{orgPhone}}."
- **Due today**: "Hi {{firstName}}, your payment of {{amountDue}} for loan {{loanNumber}} is due
  today. Thank you. {{orgName}}"
- **Overdue**: "Hi {{firstName}}, your payment of {{amountDue}} for loan {{loanNumber}} was due on
  {{dueDate}}. Please pay, or call {{orgName}} at {{orgPhone}} to make arrangements."
- **Payment received**: "{{orgName}}: we received {{amountPaid}} for loan {{loanNumber}}. Receipt
  {{receiptNumber}}. Thank you."

Rules for every collection message, enforced by review and by a template linter:

- No threats, no insults, no shaming, and no false statements about legal action.
- Messages go only to the borrower, plus co-makers who consented.
- Never contact the borrower's other contacts.
- Never use emoji.

The linter flags blocked words that the organization can configure, for example "demanda",
"kulong", and "police". Organizations can edit the templates, but the linter still runs, and every
edit is logged.

## Scheduling

- A daily job per organization, at the organization's send time (default 09:00 Asia/Manila),
  builds the reminder batch from installments:
  - due in N days (setting, default 3 and 1);
  - due today;
  - overdue by 1, 7, and 30 days (setting).
- `dedupeKey` guarantees each reminder is sent once.
- **Sending window**: default 08:00 to 20:00 Asia/Manila, configurable only inside the limits the
  organization confirms are allowed. Add the note "Verify the contact hours in SEC MC No. 18 s.
  2019". Messages created outside the window wait until it opens.
- Event-driven messages:
  - `payment.posted` sends a receipt message, if the organization enabled it.
  - Loan approved, loan rejected, KYC verified, and KYC rejected notify the borrower.
  - Staff get in-app notifications: officers for new applications and pending KYC reviews,
    managers for loans awaiting approval, cashiers for loans awaiting disbursement.
- A daily email digest for managers and owners: due today, overdue totals, and pending approvals.

## Plan metering

- `limits.smsPerMonth` counts segments sent per calendar month in Asia/Manila.
- At 80% and at 100% of the limit, the owner gets an in-app notification and an email.
- Beyond the limit, SMS is blocked (`blocked_quota`) and email still goes out.
- Starter has no SMS. Its UI explains which plans include SMS.

## UI

- **Bell**: shows the unread count. Its dropdown lists the latest 10 items. There is a full
  notification center page with "Mark all as read".
- **Settings > Notifications** (owner and admin):
  - channels, the reminder schedule, and the sending window;
  - the template editor, with a live preview using sample data, a GSM-7 and segment counter, and
    the linter results;
  - test send to the user's own number or email.
- **Message log**: filters for channel, status, and date, with recipients masked.
- **Borrower preferences page**.

## Tests

- Batch selection across the Asia/Manila day boundary, and dedupe (running the job twice sends
  nothing new).
- The sending window delays messages.
- Quota blocking and threshold alerts.
- Template escaping in HTML. Rejection of characters outside GSM-7. Segment counting golden
  values. The linter.
- Opt-out is respected for optional messages, and required notices are still delivered.
- Adapter failure, then retry, then the dead-letter list.
- Delivery webhooks: valid and invalid signatures.
- Tenant isolation for templates, logs, and notifications.

## When you finish

Follow the Definition of Done in AGENTS.md, update row 10 of `.pi/ROADMAP.md`, and document the
worker deployment and the provider setup in the README.
