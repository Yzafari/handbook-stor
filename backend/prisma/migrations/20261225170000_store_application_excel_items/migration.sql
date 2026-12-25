-- Store application excel items: items parsed from the seller's shop excel file.
ALTER TABLE "MarketStore"
  ADD COLUMN IF NOT EXISTS "applicationItems" JSONB,
  ADD COLUMN IF NOT EXISTS "applicationExcelName" TEXT;
