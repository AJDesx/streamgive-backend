# StreamGive REST API

Reference for the HTTP endpoints registered by the backend. Except for health
checks and metrics, all routes are mounted under `/v1`.

Replace angle-bracket placeholders (`<UUID>`, `<STELLAR_PUBLIC_KEY>`, etc.) with
real values. All timestamps are ISO 8601 strings unless explicitly noted as Unix
milliseconds.

> For copy-ready `curl` commands and sample responses for every public endpoint,
> see [API examples](API-EXAMPLES.md).

## Contents

- [Pagination](#pagination)
- [Authentication](#authentication)
  - [Admin signature](#admin-signature)
  - [Owner signature](#owner-signature)
- [HTTP error contract](#http-error-contract)
- [Caching and conditional requests](#caching-and-conditional-requests)
- [Integer and amount representation](#integer-and-amount-representation)
- [Health and metrics](#health-and-metrics)
- [NGOs](#ngos)
- [Donors](#donors)
- [Streams](#streams)
- [Admin](#admin)

---

## Pagination

All cursor endpoints accept an integer `limit` from `1` to `100` (default: `100`).
Omit `cursor` for the first page, then pass the previous response's `nextCursor`
unchanged while keeping the same filters and sort order. Cursors are exclusive
UUIDs pointing to the last returned row. Stop when `nextCursor` is `null`, even
if the page returns exactly `limit` items.

| `GET` endpoint                | Default / max | Cursor / offset semantics                                                                  | End of results / unknown cursor                                         |
| ----------------------------- | ------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| `/v1/streams`                 | `100` / `100` | Stream UUID, newest first                                                                  | `hasMore: false, nextCursor: null`                                      |
| `/v1/streams/:id/activity`    | `100` / `100` | Event UUID, newest first                                                                   | `hasMore: false, nextCursor: null`. Unknown UUID returns `400`.         |
| `/v1/donors`                  | `100` / `100` | Donor UUID in the requested ranking                                                        | `nextCursor: null`. Cursor outside ranking returns `400`.               |
| `/v1/ngos`                    | `100` / `100` | NGO UUID in the selected sort and search                                                   | `nextCursor: null`                                                      |
| `/v1/ngos/all`                | `100` / `100` | NGO UUID, newest first                                                                     | `nextCursor: null`                                                      |
| `/v1/ngos/:id/donors`         | `100` / `100` | Donor UUID, ascending by ID                                                                | `nextCursor: null`                                                      |
| `/v1/admin/dead-letters`      | `100` / `100` | Dead-letter UUID, newest first                                                             | `hasMore: false, nextCursor: null`. Unknown UUID returns an empty page. |
| `/v1/admin/notification-logs` | `100` / `100` | Log UUID, newest first                                                                     | `hasMore: false, nextCursor: null`. Unknown UUID returns an empty page. |
| `/v1/admin/audit-logs`        | `50` / `100`  | `offset` (default `0`, max `50000`), newest first                                          | Stop when `hasMore` is `false`.                                         |
| `/v1/ngo-applications`        | `100` / `100` | `offset` (default `0`, max `10000`). Advance by the number of items returned in each page. | Stop on an empty page or when the next offset reaches `total`.          |

- `GET /v1/ngos/:id` embeds up to 10 recent streams and returns
  `recentStreamsNextCursor` when more exist. Pass it to `GET /v1/streams`
  filtered to the same NGO.
- The donor CSV export streams the full result using internal batching.
- Other unpaged list endpoints do not accept a continuation token.

---

## Authentication

Endpoints are **Public**, **Admin signature**, or **Owner signature**.
Unknown routes return `404 {"error":"not_found"}`.

### Shared signing rules (SEP-53)

Both admin and owner signatures sign the same canonical payload string:

```text
METHOD:URL:TIMESTAMP:BODY_HASH
```

---

## Admin

### `GET /v1/admin/audit-logs`

Lists admin audit log entries in reverse chronological order (`createdAt` descending, `id` descending).

#### Authentication

Requires **Admin signature** headers (`x-admin-address`, `x-admin-signature`, `x-admin-timestamp`).

#### Query Parameters

| Parameter      | Type      | Default | Constraints / Description                                                 |
| -------------- | --------- | ------- | ------------------------------------------------------------------------- |
| `adminAddress` | `string`  | —       | Optional Stellar public key (`^G[A-Z2-7]{55}$`) to filter by admin actor. |
| `action`       | `string`  | —       | Optional action name filter (`1`–`100` chars).                            |
| `targetId`     | `string`  | —       | Optional target resource identifier filter (`1`–`200` chars).             |
| `limit`        | `integer` | `50`    | Page size (`1`–`100`).                                                    |
| `offset`       | `integer` | `0`     | Offset into matching rows (`0`–`50000`).                                  |

#### Sample Response (`200 OK`)

```json
{
  "entries": [
    {
      "id": "b6c7a8d0-1234-4f56-9abc-1234567890ef",
      "adminAddress": "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
      "action": "ngo.verify",
      "targetId": "f1e2d3c4-5678-49ab-8cde-0987654321ab",
      "metadata": { "verified": true },
      "createdAt": "2026-12-17T12:00:00.000Z"
    }
  ],
  "total": 1,
  "limit": 50,
  "offset": 0,
  "hasMore": false
}
```

#### Errors

| Status | Code / Body                                                                           | When                                                                |
| ------ | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `400`  | `{ "code": "VALIDATION_ERROR", "error": "Invalid query parameters", "details": ... }` | Invalid `adminAddress`, `action`, `targetId`, `limit`, or `offset`. |
| `401`  | `{ "error": "unauthorized" }`                                                         | Missing, expired, or invalid admin signature headers.               |
| `503`  | `{ "error": "service_unavailable" }`                                                  | Database or admin verifier unavailable.                             |
