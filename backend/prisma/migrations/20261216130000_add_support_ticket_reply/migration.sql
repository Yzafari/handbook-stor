-- Additive reply metadata for admin support ticket replies.
-- Safe to run more than once: IF NOT EXISTS / pg_constraint check.
-- No UPDATE/DELETE/INSERT/DROP/ALTER TYPE/RENAME is performed.
ALTER TABLE "SupportTicket"
  ADD COLUMN IF NOT EXISTS "reply" TEXT,
  ADD COLUMN IF NOT EXISTS "repliedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "repliedById" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'SupportTicket_repliedById_fkey'
      AND conrelid = '"SupportTicket"'::regclass
  ) THEN
    ALTER TABLE "SupportTicket"
      ADD CONSTRAINT "SupportTicket_repliedById_fkey"
      FOREIGN KEY ("repliedById") REFERENCES "User"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "SupportTicket_repliedById_idx"
  ON "SupportTicket"("repliedById");

-- Rollback (manual, if needed):
-- ALTER TABLE "SupportTicket"
--   DROP CONSTRAINT IF EXISTS "SupportTicket_repliedById_fkey";
-- DROP INDEX IF EXISTS "SupportTicket_repliedById_idx";
-- ALTER TABLE "SupportTicket"
--   DROP COLUMN IF EXISTS "repliedById",
--   DROP COLUMN IF EXISTS "repliedAt",
--   DROP COLUMN IF EXISTS "reply";
