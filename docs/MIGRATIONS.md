# Migrations

> These migration files are written but **not executed** by the engineering
> task. Run them manually during a deployment window. All statements are
> additive (`ADD COLUMN IF NOT EXISTS` + `CREATE INDEX IF NOT EXISTS`) and do
> not modify existing rows.

## add_safety_message_metadata

Path: `backend/prisma/migrations/20261216120000_add_safety_message_metadata/migration.sql`

Migration `add_safety_message_metadata` needs a manual run in the deployment
window. Before the run, keep `SAFETY_METADATA_ENABLED=false`. After the run,
set it to `true`. This migration only performs `ADD COLUMN` and
`CREATE INDEX` and does not change any existing data.

Notes:

- `location` and `videoUrl` are new nullable columns.
- `reviewNote` and `reviewedById` already existed in `SafetyMessage`; they are
  repeated with `IF NOT EXISTS` so the file is idempotent. No duplicate column
  is created.
- The requested separate `reviewedBy` column was not added because the table
  already has `reviewedById` (used by the review code). Adding a second
  reviewer column would split the audit trail. This is recorded as a manager
  decision in `docs/WEB-COMPLETION-REPORT.md`.
- The composite index `SafetyMessage_status_createdAt_idx` already exists from
  the original safety migration, so `CREATE INDEX IF NOT EXISTS` is a no-op.
- Rollback commands (manual) are documented as comments inside the migration.
  Rollback drops only the newly added columns and never touches the original
  data.

## add_market_product_deleted_at

Path: `backend/prisma/migrations/20261216121000_add_market_product_deleted_at/migration.sql`

Adds nullable `deletedAt` to `MarketProduct` for soft delete of seller
products. Before the run, keep `SELLER_PRODUCTS_SOFT_DELETE_ENABLED=false`:
soft delete still hides products through `isActive` and listing status and
does not read or write `deletedAt`. After the run, set it to `true` to enable
`deletedAt` filtering (`?includeDeleted=true` then includes soft-deleted rows
using the new column).

## add_support_ticket_reply

Path: `backend/prisma/migrations/20261216130000_add_support_ticket_reply/migration.sql`

Adds nullable reply fields to `SupportTicket`: `reply` (text), `repliedAt`
(timestamp) and `repliedById` (foreign key to `User.id` with
`ON DELETE SET NULL`). This migration has **no feature flag**, so deploy in
this order:

1. Run the migration with `IF NOT EXISTS` checks. Old backend and frontend
   keep working because the new columns are nullable and unused by old code.
2. Run `prisma generate` and deploy the new backend. It writes `reply`,
   `repliedAt` and `repliedById` and reads the `repliedBy` relation.
3. Deploy the new frontend, which shows `reply`, `repliedAt` and `repliedBy`.

The migration is idempotent and only adds columns, an index and a foreign key
constraint if missing. It does not update, delete or insert any row. If a
replied-by user is later deleted, `repliedById` becomes `NULL` while `reply`
and `repliedAt` stay unchanged. Rollback commands (manual) are comments in
the migration file.
