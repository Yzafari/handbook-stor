-- Add priority/expiresAt and createdById to Notification
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "priority" TEXT DEFAULT 'NORMAL';
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3);
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "createdById" TEXT;

-- Add priority/expiresAt to NotificationCampaign
ALTER TABLE "NotificationCampaign" ADD COLUMN IF NOT EXISTS "priority" TEXT DEFAULT 'NORMAL';
ALTER TABLE "NotificationCampaign" ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3);

-- Backfill existing notifications
UPDATE "Notification" SET "priority" = 'NORMAL' WHERE "priority" IS NULL;
