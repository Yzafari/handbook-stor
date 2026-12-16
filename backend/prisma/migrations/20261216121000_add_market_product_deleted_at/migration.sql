-- Additive soft-delete marker for seller products.
-- Safe to run more than once: IF NOT EXISTS.
-- No UPDATE/DELETE/INSERT/DROP/ALTER TYPE/RENAME is performed.
ALTER TABLE "MarketProduct"
  ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);

-- Rollback (manual, if needed):
-- ALTER TABLE "MarketProduct"
--   DROP COLUMN IF EXISTS "deletedAt";
