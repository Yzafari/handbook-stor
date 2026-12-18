-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "MarketOrderStatus" ADD VALUE 'PENDING';
ALTER TYPE "MarketOrderStatus" ADD VALUE 'REFUND_REQUESTED';
ALTER TYPE "MarketOrderStatus" ADD VALUE 'RETURN_REQUESTED';
ALTER TYPE "MarketOrderStatus" ADD VALUE 'RETURNED';

-- AlterTable
ALTER TABLE "MarketOrder" ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "completedAt" TIMESTAMP(3),
ADD COLUMN     "deliveredAt" TIMESTAMP(3),
ADD COLUMN     "shippedAt" TIMESTAMP(3),
ADD COLUMN     "statusChangedAt" TIMESTAMP(3),
ADD COLUMN     "statusChangedBy" TEXT;

-- CreateTable
CREATE TABLE "MarketOrderStatusLog" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "fromStatus" TEXT NOT NULL,
    "toStatus" TEXT NOT NULL,
    "changedBy" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketOrderStatusLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MarketOrderStatusLog_orderId_idx" ON "MarketOrderStatusLog"("orderId");

-- CreateIndex
CREATE INDEX "MarketOrderStatusLog_createdAt_idx" ON "MarketOrderStatusLog"("createdAt");

