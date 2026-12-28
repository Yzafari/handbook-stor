-- CreateTable
CREATE TABLE "MarketProductVariant" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "modelCode" TEXT NOT NULL,
    "title" TEXT,
    "specs" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketProductVariant_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "MarketListing" ADD COLUMN "variantId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "MarketProductVariant_productId_modelCode_key" ON "MarketProductVariant"("productId", "modelCode");
CREATE INDEX "MarketProductVariant_productId_idx" ON "MarketProductVariant"("productId");
CREATE INDEX "MarketListing_variantId_idx" ON "MarketListing"("variantId");

-- AddForeignKey
ALTER TABLE "MarketProductVariant" ADD CONSTRAINT "MarketProductVariant_productId_fkey" FOREIGN KEY ("productId") REFERENCES "MarketProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MarketListing" ADD CONSTRAINT "MarketListing_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "MarketProductVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;
