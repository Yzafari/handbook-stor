-- Enforce at most one non-revoked refresh token per user per platform.
-- This closes the TOCTOU race between the findFirst check and the create in
-- login/startPhoneSession: two concurrent sign-ins can no longer both succeed.
CREATE UNIQUE INDEX IF NOT EXISTS "RefreshToken_one_active_per_user_platform"
  ON "RefreshToken"("userId", "platform")
  WHERE "revokedAt" IS NULL;
