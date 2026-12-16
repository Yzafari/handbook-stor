-- Additive migration for SafetyMessage metadata.
-- Safe to run more than once: every statement uses IF NOT EXISTS.
-- No UPDATE/DELETE/INSERT/DROP/ALTER TYPE/RENAME is performed.
ALTER TABLE "SafetyMessage"
  ADD COLUMN IF NOT EXISTS "location" VARCHAR(255),
  ADD COLUMN IF NOT EXISTS "videoUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "reviewNote" TEXT,
  ADD COLUMN IF NOT EXISTS "reviewedById" TEXT REFERENCES "User"("id") ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS "SafetyMessage_status_createdAt_idx"
  ON "SafetyMessage"("status", "createdAt" DESC);

-- Rollback (manual, if needed):
-- DROP INDEX IF EXISTS "SafetyMessage_status_createdAt_idx";
-- ALTER TABLE "SafetyMessage"
--   DROP COLUMN IF EXISTS "location",
--   DROP COLUMN IF EXISTS "videoUrl";
-- Note: "reviewNote" and "reviewedById" already existed before this migration,
-- so the rollback intentionally does not drop them.
