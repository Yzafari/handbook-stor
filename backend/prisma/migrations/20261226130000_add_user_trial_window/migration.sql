-- 7-day trial window stored on the user row (UTC).
-- Paid subscription expiry stays in "Subscription"."expiresAt".
ALTER TABLE "User" ADD COLUMN "trialStartedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "trialEndsAt" TIMESTAMP(3);

-- Existing accounts get the trial anchored at their creation time.
UPDATE "User"
SET "trialStartedAt" = "createdAt",
    "trialEndsAt" = "createdAt" + INTERVAL '7 days'
WHERE "trialStartedAt" IS NULL AND "trialEndsAt" IS NULL;
