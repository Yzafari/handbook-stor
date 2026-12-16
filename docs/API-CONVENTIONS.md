# API Conventions

## Search engine degraded responses

When the search engine (OpenSearch) is unavailable, the search API still
answers with HTTP `200`, an empty result list, and `meta.searchEnabled: false`.
The response also sets the header:

```
X-Search-Status: degraded
```

The server logs a structured error with code `SEARCH_ENGINE_UNAVAILABLE`
(`requestId`, `userId`, `query`, original error message) before returning the
response, so operational monitoring still sees the failure. The web client
shows the message «جست‌وجو موقتاً در دسترس نیست، لطفاً چند لحظه بعد دوباره تلاش کنید»
when it receives `searchEnabled: false`.

## Safety message metadata feature flag

`safetyService` reads `SAFETY_METADATA_ENABLED`. While it is not `"true"`, the
service explicitly selects and writes only the legacy `SafetyMessage` columns,
so the API stays healthy before the additive migration runs. See
`docs/MIGRATIONS.md`.

## Seller product soft delete

Seller product delete is a soft delete (`isActive: false`, listing status
`INACTIVE`, and `deletedAt` after the migration + feature flag). The list
endpoint returns only active products by default and accepts
`?includeDeleted=true` to include every product. See `docs/MIGRATIONS.md`.
