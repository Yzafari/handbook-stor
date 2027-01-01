-- Add notification targeting and read-state fields.
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "targetType" TEXT;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "targetId" TEXT;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "metadata" JSONB;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "isRead" BOOLEAN NOT NULL DEFAULT false;

-- Backfill read state from the legacy readAt column.
UPDATE "Notification" SET "isRead" = true WHERE "readAt" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "Notification_userId_isRead_idx" ON "Notification"("userId", "isRead");
