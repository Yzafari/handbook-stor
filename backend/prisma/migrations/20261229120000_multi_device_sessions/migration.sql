-- Allow up to two active web sessions per user while still allowing only one
-- active phone session. The old unique index allowed only one active session
-- per platform, so a second PC/laptop login was impossible.
DROP INDEX IF EXISTS "RefreshToken_one_active_per_user_platform";

-- Speed up the active-session count used by the login policy.
CREATE INDEX IF NOT EXISTS "RefreshToken_userId_platform_active_idx"
  ON "RefreshToken"("userId", "platform")
  WHERE "revokedAt" IS NULL;
