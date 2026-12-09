-- AlterTable
ALTER TABLE "MarketOrder" ADD COLUMN     "paidAt" TIMESTAMP(3),
ADD COLUMN     "paymentAuthority" TEXT,
ADD COLUMN     "paymentRefId" TEXT;

-- CreateIndex
CREATE INDEX "MarketOrder_paymentAuthority_idx" ON "MarketOrder"("paymentAuthority");
