-- AlterTable
ALTER TABLE "MarketListing" DROP CONSTRAINT IF EXISTS "MarketListing_productId_storeId_key";

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "MarketListing_productId_storeId_variantId_key" ON "MarketListing"("productId", "storeId", "variantId");
