-- Backfill slugs for existing stores
UPDATE "MarketStore"
SET slug = LOWER(REGEXP_REPLACE(REGEXP_REPLACE(name, '[^a-zA-Z0-9\u0600-\u06FF\\s-]', '', 'g'), '\\s+', '-', 'g'))
WHERE slug IS NULL AND name IS NOT NULL;

-- For stores without a name, use the store code
UPDATE "MarketStore"
SET slug = CONCAT('store-', SUBSTRING(id, 1, 8))
WHERE slug IS NULL;

-- Make slug NOT NULL after backfill
ALTER TABLE "MarketStore" ALTER COLUMN slug SET NOT NULL;