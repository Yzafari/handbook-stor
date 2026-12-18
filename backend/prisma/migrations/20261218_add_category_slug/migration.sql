-- Add slug column to MarketCategory
ALTER TABLE "MarketCategory" ADD COLUMN "slug" TEXT;

-- Backfill existing categories (none exist, but just in case)
UPDATE "MarketCategory" SET "slug" = LOWER(REPLACE(name, ' ', '-')) WHERE "slug" IS NULL;

-- Make slug NOT NULL
ALTER TABLE "MarketCategory" ALTER COLUMN "slug" SET NOT NULL;

-- Add unique constraint
CREATE UNIQUE INDEX "MarketCategory_slug_key" ON "MarketCategory"("slug");