-- Device info for admin session view + session version on refresh tokens.
ALTER TABLE "RefreshToken"
  ADD COLUMN IF NOT EXISTS "tokenVersion" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "deviceModel" TEXT,
  ADD COLUMN IF NOT EXISTS "deviceType" TEXT,
  ADD COLUMN IF NOT EXISTS "os" TEXT,
  ADD COLUMN IF NOT EXISTS "browser" TEXT;

-- Backfill existing rows with the current user version so live sessions stay valid.
UPDATE "RefreshToken" rt
SET "tokenVersion" = u."tokenVersion"
FROM "User" u
WHERE rt."userId" = u."id";
