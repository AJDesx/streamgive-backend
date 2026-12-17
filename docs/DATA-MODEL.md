# Data model and API statistics

Reference for the persistence model, domain glossary, and derived API statistics.
All monetary and rate amounts are represented as decimal strings in each token's
base units unless noted otherwise.

## Contents

- [Entity relationship diagram](#entity-relationship-diagram)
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
    Ngo ||--o{ Stream : receives
    NgoApplication ||--o| NgoApplicationContactChallenge : verifies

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
    NgoApplicationContactChallenge {
        string tokenHash PK
        string applicationId FK, UK
        datetime expiresAt
        datetime createdAt
    }
    NgoApplicationChallenge {
        string challenge PK
        string ownerAddress
        datetime expiresAt
    }
    AdminAuditLog {
        string id PK
        string adminAddress
        string action
        string targetId
        string summary
        datetime createdAt
    }
    WebhookDelivery {
        string id PK
        string deliveryKey UK
        string eventId
        string eventType
        string channel
        string url
        string secret
        string previousSecret
        datetime previousSecretExpiresAt
        string payload
        WebhookDeliveryStatus status
        int attempts
        int maxAttempts
        datetime nextAttemptAt
        datetime lockedUntil
        string lastError
        datetime completedAt
        datetime createdAt
        datetime updatedAt
    }
```

---

## NGO application and operations tables

### NgoApplicationContactChallenge (`ngo_application_contact_challenges`)

Short-lived contact-verification challenge for an NGO application. Only a hash
of the token is stored, never the token itself.

| Field | Type | Notes |
| --- | --- | --- |
| `tokenHash` | string | Primary key (`token_hash`). Hash of the verification token. |
| `applicationId` | string | Unique FK to `NgoApplication.id` (`application_id`). At most one active challenge per application. |
| `expiresAt` | datetime | Challenge expiry (`expires_at`). Indexed for cleanup. |
| `createdAt` | datetime | Defaults to now (`created_at`). |

Relations: belongs to one `NgoApplication` (one-to-one); deleting the
application cascades to its challenge.

### NgoApplicationChallenge (`ngo_application_challenges`)

Short-lived challenge issued to a wallet that is about to submit an NGO
application, so ownership of the address can be proven by signature. It has no
foreign keys; it is tied to a wallet only through `ownerAddress`.

| Field | Type | Notes |
| --- | --- | --- |
| `challenge` | string | Primary key. The challenge value to be signed. |
| `ownerAddress` | string | Wallet address the challenge was issued to (`owner_address`). |
| `expiresAt` | datetime | Challenge expiry (`expires_at`). |

Indexed on (`ownerAddress`, `expiresAt`).

### AdminAuditLog (`admin_audit_logs`)

Immutable record of each successful signed-admin mutation. Summaries are
written without request bodies so secrets and sensitive submitted values are
never copied into the audit trail. It has no foreign keys; `targetId` is a
free-form reference to the affected record.

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | Primary key, UUID. |
| `adminAddress` | string | Address of the admin who performed the action (`admin_address`). |
| `action` | string | Action identifier. |
| `targetId` | string | Identifier of the affected record (`target_id`). |
| `summary` | string | Short description, max 240 characters. |
| `createdAt` | datetime | Defaults to now (`created_at`). |

Indexed on (`createdAt`, `id`), (`adminAddress`, `createdAt`),
(`action`, `createdAt`) and (`targetId`, `createdAt`).

### WebhookDelivery (`webhook_deliveries`)

Durable per-destination webhook delivery attempt. The URL and secret are
snapshotted when the delivery is queued, so retries remain possible if an
endpoint is later edited or deleted. It has no foreign keys.

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | Primary key, UUID. |
| `deliveryKey` | string | Unique key for the delivery (`delivery_key`). |
| `eventId` | string? | Source event, if any (`event_id`). |
| `eventType` | string | Event type (`event_type`). |
| `channel` | string | Delivery channel. |
| `url` | string | Destination URL snapshot. |
| `secret` | string? | Signing secret snapshot. |
| `previousSecret` | string? | Prior secret kept during rotation (`previous_secret`). |
| `previousSecretExpiresAt` | datetime? | When the previous secret stops being valid (`previous_secret_expires_at`). |
| `payload` | string | Serialized request body. |
| `status` | `WebhookDeliveryStatus` | `PENDING` (default), `SUCCEEDED` or `FAILED`. |
| `attempts` | int | Attempts made so far; defaults to 0. |
| `maxAttempts` | int | Attempt limit; defaults to 5 (`max_attempts`). |
| `nextAttemptAt` | datetime | When the next attempt is due; defaults to now (`next_attempt_at`). |
| `lockedUntil` | datetime? | Worker lease expiry (`locked_until`). |
| `lastError` | string? | Last failure message (`last_error`). |
| `completedAt` | datetime? | Set when the delivery finishes (`completed_at`). |
| `createdAt` | datetime | Defaults to now (`created_at`). |
| `updatedAt` | datetime | Updated automatically (`updated_at`). |

Indexed on (`status`, `nextAttemptAt`) and (`lockedUntil`).
