-- Add platform and lastActivityAt to RefreshToken
ALTER TABLE "RefreshToken" ADD COLUMN IF NOT EXISTS "platform" TEXT NOT NULL DEFAULT 'WEB';
ALTER TABLE "RefreshToken" ADD COLUMN IF NOT EXISTS "lastActivityAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX IF NOT EXISTS "RefreshToken_userId_platform_revokedAt_idx" ON "RefreshToken"("userId", "platform", "revokedAt");