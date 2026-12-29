---
description: Phase 4 - move KYC documents from base64 inside MongoDB to private S3-compatible storage, with direct uploads, server-side validation, and signed downloads
argument-hint: "[extra instructions, for example the storage provider]"
---
# Phase 4: KYC document storage

Additional instructions from the user: ${@:-none}

## Why

- KYC files are stored as base64 inside the Customer document. Three 5 MB files exceed MongoDB's
  16 MB document limit (BUG-08).
- On Vercel, request bodies over 4.5 MB are rejected, so the 5 MB upload limit is unreachable
  (BUG-29).
- Files make every customer query heavy, they bloat backups, they have no checksums, and the
  50 MB JSON body limit (SEC-13) exists only because of them.

## Prerequisites

Phases 0 to 3 are done. In particular, SEC-02 (document access checks) and SEC-06 (viewer XSS) are
fixed. Confirm both before you start.

## Design

### Storage adapter

- Create `server/services/storage/` with one interface: `createUploadUrl`, `headObject`,
  `getObjectStream`, `createDownloadUrl`, `deleteObject`.
- Implementations:
  - `s3`, using `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner`. It works with AWS S3,
    Cloudflare R2, DigitalOcean Spaces, and MinIO through `S3_ENDPOINT` and `S3_FORCE_PATH_STYLE`.
  - `local`, a directory on disk, for tests.
- Settings: `STORAGE_DRIVER`, `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`,
  `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE`. Validate them in `config/env.js`, and add them to
  `.env.example` and the README.
- Bucket rules: private, no public ACLs, server-side encryption on, and CORS only for `CLIENT_URL`
  with the methods the direct upload needs.

### Document model

Store documents in their own collection, `server/models/Document.js`, instead of embedding them.
Fields:

- `ownerType`: `customer` now, `loan` later.
- `ownerId`, `category`, `documentType`.
- `originalName`, sanitized.
- `storageKey`, `mimeType` (detected), `sizeBytes`, `sha256`.
- `status`, `verifiedBy`, `verifiedAt`, `rejectionReason`, `notes`.
- `uploadedBy`, `uploadState` (`pending`, `ready`, or `rejected`), and `deletedAt` for soft delete.
- Reserve an `organization` field for phase 5.

Index on `ownerType` with `ownerId`, and on `status`.

### Upload flow (direct to storage, so it works on serverless)

1. `POST /api/customers/:id/documents/upload-url` with `{ category, documentType, fileName,
   mimeType, sizeBytes }`.
   - The server checks access with the SEC-02 loader, the allowlist (PDF, JPEG, PNG), and the size
     (at most 5 MB). It creates a `pending` Document with the key
     `customers/<customerId>/<random uuid>.<ext>`. The original filename never goes into the key.
   - It returns a presigned PUT or POST URL that expires in 5 minutes and is constrained to the
     declared content type and length.
2. The browser uploads the file straight to storage.
3. `POST /api/customers/:id/documents/:docId/complete`.
   - The server reads the object: its size, and the first bytes for `file-type` detection. It
     computes the SHA-256 by streaming the object. If the detected type or the size does not match
     the declared values, it deletes the object and marks the document `rejected`. Otherwise it
     marks it `ready`, sets the KYC status as in BUG-11, and writes DOCUMENT_UPLOADED.
4. A cleanup job, or the next request, removes `pending` documents older than 1 hour, together
   with their objects.

### Download flow

- `GET /api/customers/:id/documents/:docId/url`: after the access check, return a presigned GET URL
  valid for 60 seconds, with `ResponseContentType` set to the stored type and
  `ResponseContentDisposition` set to inline with the sanitized name. Write DOCUMENT_VIEWED.
- The client viewer from SEC-06 shows images in a modal and opens PDFs in a new tab with
  `noopener`. Never use `document.write`.
- The `local` driver streams through the API instead, with `X-Content-Type-Options: nosniff`.

### Deletion and retention

- Deletion is a soft delete with a reason, following the SEC-02 rules for who may delete. A job
  removes the object after the retention period.
- Add the organization setting `kycRetentionMonths`. Show the configured value in the UI and note:
  "Confirm the required retention period with counsel." AMLA record keeping commonly requires 5
  years after the relationship ends.

### Optional malware scan

If `CLAMAV_HOST` is set, stream the object to clamd during the complete step. On detection,
quarantine the object: set the document to `rejected` with the reason "Failed security scan", and
send a staff notification later in phase 10.

### Migration

Add `server/scripts/migrate-documents-to-storage.js`. For each customer with embedded documents:

- decode the base64, detect the type, upload the object, and create a Document that keeps the same
  `_id`, so existing references still work;
- verify the checksum by reading the object back;
- `$unset` the embedded `fileData`.

Requirements: `--dry-run`, resumable (skip documents already migrated), batches of 50, and a final
report of counts, failures, and total bytes.

After the migration, remove `fileData` and the embedded document array from the Customer schema.
Update the KYC submit and review logic to use the Document collection. Remove the interim guards
from BUG-08 and BUG-29. Lower the JSON body limit to 1 MB everywhere (SEC-13).

### Usage for plans

Add `storageUsage(organization)`, the sum of `sizeBytes` for live documents. Phase 6 uses it for
`limits.storageBytes`. Show usage to admins.

## Tests

- Valid PNG and PDF uploads, using the local driver or MinIO.
- An HTML file renamed to .png is rejected at the complete step.
- An object larger than declared is rejected.
- Borrower B gets 404 for borrower A's upload URL, download URL, and complete call.
- The presigned URL expiry is 60 seconds for downloads and 5 minutes for uploads (assert the
  parameters).
- The migration script on fixtures: a dry run changes nothing, a real run migrates, and a second
  run does nothing.
- Pending-upload cleanup.

## Out of scope

Loan documents and contracts (a later phase), eKYC vendor integration (backlog), and image EXIF
stripping (list it as a follow-up).

## When you finish

Follow the Definition of Done in AGENTS.md, update row 4 of `.pi/ROADMAP.md`, and document the
storage setup for local use (MinIO) and for production (bucket, CORS, encryption, credentials) in
the README.
