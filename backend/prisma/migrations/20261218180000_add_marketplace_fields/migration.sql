-- CreateEnum
CREATE TYPE "SettlementStatus" AS ENUM ('PENDING', 'APPROVED', 'PAID', 'CANCELLED');

-- CreateEnum
CREATE TYPE "TransactionType" AS ENUM ('PAYMENT', 'REFUND', 'SETTLEMENT', 'COMMISSION');

-- AlterTable
ALTER TABLE "MarketListing" ADD COLUMN     "discountPercent" DECIMAL(5,2) NOT NULL DEFAULT 0,
ADD COLUMN     "finalPrice" DECIMAL(12,2);

-- AlterTable
ALTER TABLE "MarketProduct" ADD COLUMN     "discountPercent" DECIMAL(5,2),
ADD COLUMN     "imageUrl" TEXT,
ADD COLUMN     "isFeatured" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "isPromoted" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "MarketStore" ADD COLUMN     "slug" TEXT;

-- AlterTable
ALTER TABLE "Notification" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "SafetyMessage" ALTER COLUMN "location" SET DATA TYPE TEXT;

-- CreateTable
CREATE TABLE "MarketSettlement" (
    "id" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "orderItemId" TEXT,
    "grossAmount" DECIMAL(14,2) NOT NULL,
    "commissionRate" DECIMAL(5,2) NOT NULL,
    "commissionAmount" DECIMAL(14,2) NOT NULL,
    "netAmount" DECIMAL(14,2) NOT NULL,
    "status" "SettlementStatus" NOT NULL DEFAULT 'PENDING',
    "paidAt" TIMESTAMP(3),
    "paymentRef" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketSettlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketTransaction" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "sellerId" TEXT,
    "orderId" TEXT,
    "type" "TransactionType" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'IRR',
    "gatewayRef" TEXT,
    "status" TEXT NOT NULL DEFAULT 'SUCCESS',
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MarketSettlement_sellerId_idx" ON "MarketSettlement"("sellerId");

-- CreateIndex
CREATE INDEX "MarketSettlement_orderId_idx" ON "MarketSettlement"("orderId");

-- CreateIndex
CREATE INDEX "MarketSettlement_status_idx" ON "MarketSettlement"("status");

-- CreateIndex
CREATE INDEX "MarketTransaction_userId_idx" ON "MarketTransaction"("userId");

-- CreateIndex
CREATE INDEX "MarketTransaction_sellerId_idx" ON "MarketTransaction"("sellerId");

-- CreateIndex
CREATE INDEX "MarketTransaction_orderId_idx" ON "MarketTransaction"("orderId");

-- CreateIndex
CREATE INDEX "MarketTransaction_type_idx" ON "MarketTransaction"("type");

-- CreateIndex
CREATE UNIQUE INDEX "MarketStore_slug_key" ON "MarketStore"("slug");

-- AddForeignKey
ALTER TABLE "MarketSettlement" ADD CONSTRAINT "MarketSettlement_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "MarketStore"("id") ON DELETE RESTRICT ON UPDATE CASCADE;