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

---

## Pagination

All cursor endpoints accept an integer `limit` from `1` to `100` (default: `100`).
Omit `cursor` for the first page, then pass the previous response's `nextCursor`
unchanged while keeping the same filters and sort order. Cursors are exclusive
UUIDs pointing to the last returned row. Stop when `nextCursor` is `null`, even
if the page returns exactly `limit` items.

| `GET` endpoint                | Default / max | Cursor / offset semantics                                                                  | End of results / unknown cursor                                          |
| ----------------------------- | ------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| `/v1/streams`                 | `100` / `100` | Stream UUID, newest first                                                                  | `hasMore: false, nextCursor: null`                                       |
| `/v1/streams/:id/activity`    | `100` / `100` | Event UUID, newest first                                                                   | `hasMore: false, nextCursor: null`. Unknown UUID returns `400`.          |
| `/v1/donors`                  | `100` / `100` | Donor UUID in the requested ranking                                                        | `nextCursor: null`. Cursor outside ranking returns `400`.                |
| `/v1/ngos`                    | `100` / `100` | NGO UUID in the selected sort and search                                                   | `nextCursor: null`                                                       |
| `/v1/ngos/all`                | `100` / `100` | NGO UUID, newest first                                                                     | `nextCursor: null`                                                       |
| `/v1/ngos/:id/donors`         | `100` / `100` | Donor UUID, ascending by ID                                                                | `nextCursor: null`                                                       |
| `/v1/admin/dead-letters`      | `100` / `100` | Dead-letter UUID, newest first                                                             | `hasMore: false, nextCursor: null`. Unknown UUID returns an empty page.  |
| `/v1/admin/notification-logs` | `100` / `100` | Log UUID, newest first                                                                     | `hasMore: false, nextCursor: null`. Unknown UUID returns an empty page.  |
| `/v1/ngo-applications`        | `100` / `100` | `offset` (default `0`, max `10000`). Advance by the number of items returned in each page. | Stop on an empty page or when the next offset reaches `total`.           |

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