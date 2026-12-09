-- CreateEnum
CREATE TYPE "MarketOrderStatus" AS ENUM ('AWAITING_SUPPORT', 'AWAITING_PAYMENT', 'REJECTED', 'CANCELLED', 'PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'COMPLETED', 'REFUND_PENDING', 'REFUNDED', 'DISPUTED');

-- CreateEnum
CREATE TYPE "MarketSellerOrderStatus" AS ENUM ('PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'DISPUTED');

-- CreateTable
CREATE TABLE "MarketCart" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketCart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketCartItem" (
    "id" TEXT NOT NULL,
    "cartId" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketCartItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketOrder" (
    "id" TEXT NOT NULL,
    "orderNumber" TEXT NOT NULL,
    "authority" TEXT,
    "buyerId" TEXT NOT NULL,
    "cartName" TEXT,
    "status" "MarketOrderStatus" NOT NULL DEFAULT 'AWAITING_SUPPORT',
    "buyerPhone" TEXT NOT NULL,
    "companyName" TEXT,
    "shipProvince" TEXT NOT NULL,
    "shipCity" TEXT NOT NULL,
    "shipAddress" TEXT NOT NULL,
    "buyerNote" TEXT,
    "currency" TEXT NOT NULL,
    "itemsSubtotal" DECIMAL(18,0) NOT NULL,
    "taxTotal" DECIMAL(18,0) NOT NULL,
    "shippingTotal" DECIMAL(18,0),
    "grandTotal" DECIMAL(18,0),
    "taxNote" TEXT,
    "termsVersion" TEXT NOT NULL,
    "termsAcceptedAt" TIMESTAMP(3) NOT NULL,
    "giftApplied" BOOLEAN NOT NULL DEFAULT false,
    "reviewNote" TEXT,
    "reviewedById" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketSellerOrder" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "storeCode" TEXT NOT NULL,
    "storeName" TEXT NOT NULL,
    "status" "MarketSellerOrderStatus" NOT NULL DEFAULT 'PENDING',
    "itemsSubtotal" DECIMAL(18,0) NOT NULL,
    "taxTotal" DECIMAL(18,0) NOT NULL,
    "shippingAmount" DECIMAL(18,0),
    "shippingNote" TEXT,
    "commissionRateBp" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketSellerOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketOrderItem" (
    "id" TEXT NOT NULL,
    "sellerOrderId" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productCode" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "unitPrice" DECIMAL(18,0) NOT NULL,
    "currency" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "lineSubtotal" DECIMAL(18,0) NOT NULL,
    "taxRateBp" INTEGER NOT NULL DEFAULT 0,
    "taxAmount" DECIMAL(18,0) NOT NULL DEFAULT 0,

    CONSTRAINT "MarketOrderItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketTaxRule" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "rateBp" INTEGER NOT NULL,
    "categoryId" TEXT,
    "isExempt" BOOLEAN NOT NULL DEFAULT false,
    "validFrom" TIMESTAMP(3) NOT NULL,
    "validTo" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketTaxRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketSetting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketSetting_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "MarketAuction" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "currentPrice" DECIMAL(18,0),
    "endsAt" TIMESTAMP(3) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketAuction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketJob" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "organization" TEXT NOT NULL,
    "location" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MarketCart_userId_name_key" ON "MarketCart"("userId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "MarketCartItem_cartId_listingId_key" ON "MarketCartItem"("cartId", "listingId");

-- CreateIndex
CREATE UNIQUE INDEX "MarketOrder_orderNumber_key" ON "MarketOrder"("orderNumber");

-- CreateIndex
CREATE UNIQUE INDEX "MarketOrder_authority_key" ON "MarketOrder"("authority");

-- CreateIndex
CREATE INDEX "MarketOrder_buyerId_createdAt_idx" ON "MarketOrder"("buyerId", "createdAt");

-- CreateIndex
CREATE INDEX "MarketOrder_status_createdAt_idx" ON "MarketOrder"("status", "createdAt");

-- CreateIndex
CREATE INDEX "MarketSellerOrder_orderId_idx" ON "MarketSellerOrder"("orderId");

-- CreateIndex
CREATE INDEX "MarketSellerOrder_storeId_status_idx" ON "MarketSellerOrder"("storeId", "status");

-- CreateIndex
CREATE INDEX "MarketOrderItem_sellerOrderId_idx" ON "MarketOrderItem"("sellerOrderId");

-- CreateIndex
CREATE INDEX "MarketTaxRule_isActive_validFrom_idx" ON "MarketTaxRule"("isActive", "validFrom");

-- AddForeignKey
ALTER TABLE "MarketCart" ADD CONSTRAINT "MarketCart_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketCartItem" ADD CONSTRAINT "MarketCartItem_cartId_fkey" FOREIGN KEY ("cartId") REFERENCES "MarketCart"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketCartItem" ADD CONSTRAINT "MarketCartItem_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "MarketListing"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketOrder" ADD CONSTRAINT "MarketOrder_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketSellerOrder" ADD CONSTRAINT "MarketSellerOrder_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "MarketOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketSellerOrder" ADD CONSTRAINT "MarketSellerOrder_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "MarketStore"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketOrderItem" ADD CONSTRAINT "MarketOrderItem_sellerOrderId_fkey" FOREIGN KEY ("sellerOrderId") REFERENCES "MarketSellerOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketTaxRule" ADD CONSTRAINT "MarketTaxRule_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "MarketCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
