-- AlterTable
ALTER TABLE "MarketOrder" ADD COLUMN     "carrier" TEXT,
ADD COLUMN     "estimatedDelivery" TIMESTAMP(3),
ADD COLUMN     "shippingNote" TEXT,
ADD COLUMN     "trackingCode" TEXT;

