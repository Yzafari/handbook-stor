-- Security hardening: user-defined security question for passwordless login,
-- activation codes bound to an account identifier, and login attempt history.
--
-- Safe for existing data: every change is additive and guarded, no column or
-- row is dropped. Existing rows get valid defaults and identifiers are
-- backfilled where possible.

ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "securityQuestion" TEXT,
  ADD COLUMN IF NOT EXISTS "securityAnswerHash" TEXT,
  ADD COLUMN IF NOT EXISTS "securityAnswerAttempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "securityAnswerLockedUntil" TIMESTAMP(3);

ALTER TABLE "ActivationCode"
  ADD COLUMN IF NOT EXISTS "identifier" TEXT;

-- Backfill the bound identifier for codes that already belong to a user.
UPDATE "ActivationCode" ac
SET "identifier" = COALESCE(u."identifier", u."phoneNumber")
FROM "User" u
WHERE ac."userId" = u."id"
  AND ac."identifier" IS NULL;

-- Older codes that were never bound to any account cannot be safely assigned
-- to a user. Keep their rows, but mark them REVOKED so they cannot activate
-- an arbitrary account. Admins can issue new bound codes.
UPDATE "ActivationCode"
SET "status" = 'REVOKED'
WHERE "userId" IS NULL
  AND "identifier" IS NULL
  AND "status" = 'ACTIVE';

CREATE TABLE IF NOT EXISTS "LoginAttempt" (
  "id" TEXT NOT NULL,
  "identifier" TEXT,
  "phoneNumber" TEXT,
  "userId" TEXT,
  "action" TEXT NOT NULL,
  "outcome" TEXT NOT NULL,
  "reason" TEXT,
  "ip" TEXT,
  "userAgent" TEXT,
  "installationId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LoginAttempt_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "LoginAttempt_identifier_createdAt_idx" ON "LoginAttempt"("identifier", "createdAt");
CREATE INDEX IF NOT EXISTS "LoginAttempt_action_createdAt_idx" ON "LoginAttempt"("action", "createdAt");
CREATE INDEX IF NOT EXISTS "LoginAttempt_outcome_createdAt_idx" ON "LoginAttempt"("outcome", "createdAt");
CREATE INDEX IF NOT EXISTS "LoginAttempt_createdAt_idx" ON "LoginAttempt"("createdAt");
