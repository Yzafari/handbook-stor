-- Additive migration: permanent registry of issued subscription codes.
-- Existing codes and codes recorded in the audit log are preserved here.
-- A code changed manually or deleted with its subscription stays registered.

CREATE TABLE "SubscriptionCodeHistory" (
    "code" TEXT NOT NULL,
    "subscriptionId" TEXT,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SubscriptionCodeHistory_pkey" PRIMARY KEY ("code")
);

CREATE INDEX "SubscriptionCodeHistory_subscriptionId_idx" ON "SubscriptionCodeHistory"("subscriptionId");

ALTER TABLE "SubscriptionCodeHistory"
    ADD CONSTRAINT "SubscriptionCodeHistory_subscriptionId_fkey"
    FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill all currently held codes.
INSERT INTO "SubscriptionCodeHistory" ("code", "subscriptionId", "issuedAt")
SELECT "subscriptionCode", "id", COALESCE("createdAt", "startDate")
FROM "Subscription"
WHERE "subscriptionCode" IS NOT NULL
ON CONFLICT ("code") DO NOTHING;

-- Backfill previous and new codes recorded by manual code changes.
INSERT INTO "SubscriptionCodeHistory" ("code", "subscriptionId", "issuedAt")
SELECT DISTINCT code, NULL, "createdAt"
FROM (
    SELECT
        NULLIF(("details"::jsonb)->'metadata'->>'previousCode', '') AS code,
        "createdAt"
    FROM "AdminLog"
    WHERE "action" = 'ADMIN_SUBSCRIPTION_CODE_CHANGED'
      AND "details" IS NOT NULL
    UNION ALL
    SELECT
        NULLIF(("details"::jsonb)->'metadata'->>'newCode', '') AS code,
        "createdAt"
    FROM "AdminLog"
    WHERE "action" = 'ADMIN_SUBSCRIPTION_CODE_CHANGED'
      AND "details" IS NOT NULL
) AS codes
WHERE code ~ '^[0-9]{9,20}$'
ON CONFLICT ("code") DO NOTHING;
