-- Additive migration: subscription source (gift badge), suspended status,
-- plan feature policy, and deduplicated expiry notifications.
-- No existing data is removed or rewritten.

ALTER TYPE "SubscriptionStatus" ADD VALUE IF NOT EXISTS 'SUSPENDED';

ALTER TABLE "Subscription" ADD COLUMN "source" TEXT NOT NULL DEFAULT 'PURCHASE';
ALTER TABLE "Plan" ADD COLUMN "features" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "Notification" ADD COLUMN "subscriptionId" TEXT;
ALTER TABLE "Notification" ADD COLUMN "dedupeKey" TEXT;

CREATE UNIQUE INDEX "Notification_dedupeKey_key" ON "Notification"("dedupeKey");
CREATE INDEX "Notification_subscriptionId_idx" ON "Notification"("subscriptionId");
ALTER TABLE "Notification"
  ADD CONSTRAINT "Notification_subscriptionId_fkey"
  FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
