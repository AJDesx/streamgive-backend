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