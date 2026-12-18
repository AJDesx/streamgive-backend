# Data model and API statistics

Reference for the persistence model, domain glossary, and derived API statistics.
All monetary and rate amounts are represented as decimal strings in each token's
base units unless noted otherwise.

## Contents

- [Entity relationship diagram](#entity-relationship-diagram)
- [DonorEmailAlert](#donoremailalert)
- [IdempotencyRecord](#idempotencyrecord)
- [Status values](#status-values)
  - [`StreamStatus`](#streamstatus)
  - [`WebhookDeliveryStatus`](#webhookdeliverystatus)
- [Glossary](#glossary)
- [Derived statistics](#derived-statistics)
  - [Committed amount rules](#committed-amount-rules)
  - [`GET /ngos/:id` and `GET /ngos/lookup`](#get-ngosid-and-get-ngoslookup)
  - [`GET /impact/:ngoId`](#get-impactngoid)

---

## Entity relationship diagram

```mermaid
erDiagram
    Donor ||--o{ Stream : creates
    Donor ||--o{ DonorEmailAlert : "registers (by address, no FK)"
    Ngo ||--o{ Stream : receives

    Donor {
        string id PK
        string address UK
        datetime createdAt
    }
    Ngo {
        string id PK
        string ownerAddress UK
        string name
        string displayName
        boolean verified
        datetime createdAt
        datetime updatedAt
    }
    Stream {
        string id PK
        bigint onChainId UK
        string donorId FK
        string ngoId FK
        string tokenAddress
        string rate
        string balance
        string withdrawn
        StreamStatus status
        datetime createdAt
        datetime updatedAt
    }
    NgoApplication {
        string id PK
        string ownerAddress
        string name
        string description
        string website
        string contactEmail
        string country
        NgoApplicationStatus status
        string reviewNote
        datetime createdAt
        datetime updatedAt
    }
    IndexerCheckpoint {
        string id PK
        int lastLedger
        datetime updatedAt
    }
    DonorEmailAlert {
        string id PK
        string donorAddress
        string email
        string verificationTokenHash UK
        datetime verificationExpiresAt
        datetime lastVerificationSentAt
        datetime verifiedAt
        string unsubscribeToken UK
        datetime createdAt
        datetime updatedAt
    }
    IdempotencyRecord {
        string key PK
        string requestHash
        int statusCode
        json response
        datetime createdAt
        datetime expiresAt
    }
```

## DonorEmailAlert

Table `donor_email_alerts`. An email address a donor registered to receive
alerts about their streams. Alerts are sent only to rows with `verifiedAt` set.

| Field                    | Type        | Description                                                                                |
| ------------------------ | ----------- | ------------------------------------------------------------------------------------------ |
| `id`                     | `uuid`      | Primary key.                                                                               |
| `donorAddress`           | `string`    | Stellar address of the donor the alerts are about.                                         |
| `email`                  | `string`    | Address that receives the alerts. Personal data.                                           |
| `verificationTokenHash`  | `string?`   | SHA-256 of the one-time confirmation token. Unique. Cleared once the address is confirmed. |
| `verificationExpiresAt`  | `datetime?` | When the confirmation token stops working (24 hours after it is sent). Cleared on confirm. |
| `lastVerificationSentAt` | `datetime?` | When the last confirmation email was sent. Used for a 5 minute resend cooldown.            |
| `verifiedAt`             | `datetime?` | Set when the donor confirms the address. `null` means no alerts are sent.                  |
| `unsubscribeToken`       | `string`    | Secret in every email's one-click unsubscribe link. Unique.                                |
| `createdAt`, `updatedAt` | `datetime`  | Row timestamps.                                                                            |

**Relations.** None enforced by the database. `donorAddress` matches
`Donor.address` by value only, so an alert can exist for an address the indexer
has not seen. The model has no foreign keys and no Prisma relations.

**Constraints and indexes.** `(donorAddress, email)` is unique, so one address
can be registered once per donor. `verificationTokenHash` and
`unsubscribeToken` are unique. `donorAddress` is indexed.

**Lifecycle.** `POST /v1/donors/{address}/email-alerts` creates the row and
sends a confirmation link. Confirming sets `verifiedAt` and clears the token
fields. The unsubscribe link deletes the row. See
[Data retention](DATA-RETENTION.md) for how long rows are kept.

## IdempotencyRecord

Table `idempotency_records`. Stores the result of a write request that includes
an `Idempotency-Key` header, so a retry can receive the original response
instead of repeating the write. The key combines the request scope and client
key, such as `ngo-applications:<client-key>`.

| Field         | Type       | Description                                                           |
| ------------- | ---------- | --------------------------------------------------------------------- |
| `key`         | `string`   | Primary key containing the scope and client-provided idempotency key. |
| `requestHash` | `string`   | SHA-256 of the request body; detects reuse with a different body.     |
| `statusCode`  | `int?`     | Original response status; `null` while the first request is running.  |
| `response`    | `Json?`    | Original response body, stored for replay.                            |
| `createdAt`   | `datetime` | When the record was created.                                          |
| `expiresAt`   | `datetime` | When the stored result expires.                                       |

**Relations.** None. The record is a request-level cache and has no foreign
keys or Prisma relations to the resource affected by the write.

**Constraints and indexes.** `key` is the primary key. `expiresAt` is indexed
for expiry cleanup.

**Lifecycle.** A completed request stores its status and response for replay.
The same key with a different request-body hash is rejected; an in-progress
request is reported as such. Records expire after the configured idempotency
window.

## Status values

### `StreamStatus`

Column `streams.status`. Streams are changed only by the indexer, which applies
donation-vault contract events. An event that does not fit the current status
(for example a `pause` for a stream that is not `ACTIVE`) is ignored, so
replaying an event changes nothing.

| Value       | Meaning                                                            | What moves a row into it                                                                                                                                                  |
| ----------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ACTIVE`    | Funds accrue to the NGO. Default for a new row.                    | The `create` event inserts the stream as `ACTIVE`. A `resume` event moves a `PAUSED` stream back; it clears `pausedAt` and shifts `updatedAt` forward by the paused time. |
| `PAUSED`    | The donor paused the stream; accrual stops and `pausedAt` is set.  | A `pause` event on an `ACTIVE` stream. It records `pausedAt` and leaves `updatedAt` untouched. A paused stream's remaining time is measured up to `pausedAt`.             |
| `CANCELLED` | Terminal. Accrued funds went to the NGO and the rest was refunded. | A `cancel` event, from any other status. A cancelled stream ignores later `withdraw`, `pause`, `resume` and repeated `cancel` events.                                     |

`pausedAt` is `null` unless the status is `PAUSED`.

### `WebhookDeliveryStatus`

Column `webhook_deliveries.status`. One row is one queued delivery of one
notification to one webhook destination. The worker retries a `PENDING` row
until it succeeds or uses up `maxAttempts` (5).

| Value       | Meaning                                                | What moves a row into it                                                                                                                                                                                                                           |
| ----------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PENDING`   | Waiting for a first attempt or for a retry. Default.   | The row is queued when a notification is sent. It also stays or returns to `PENDING` after a failed attempt that leaves attempts to spare; `nextAttemptAt` is set with an exponential backoff (1 second doubling, capped at 1 hour).               |
| `SUCCEEDED` | Terminal. The destination accepted the delivery.       | An attempt succeeds. `completedAt` is set and `lastError` is cleared.                                                                                                                                                                              |
| `FAILED`    | Terminal. The delivery is given up and is not retried. | A failed attempt is the last one allowed (`attempts` has reached `maxAttempts`), or the worker finds a `PENDING` row at `maxAttempts` whose lease has expired, which means the process crashed mid-attempt. `lastError` and `completedAt` are set. |

`SUCCEEDED` and `FAILED` rows are never attempted again. While an attempt runs
the row stays `PENDING` with `lockedUntil` set, so other instances skip it.
