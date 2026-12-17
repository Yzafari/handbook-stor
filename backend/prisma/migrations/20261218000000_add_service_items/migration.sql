-- CreateEnum
CREATE TYPE "ServiceItemKind" AS ENUM ('LINK', 'API');

-- CreateTable
CREATE TABLE "ServiceItem" (
    "id" TEXT NOT NULL,
    "kind" "ServiceItemKind" NOT NULL DEFAULT 'LINK',
    "title" TEXT NOT NULL,
    "description" TEXT,
    "url" TEXT,
    "endpoint" TEXT,
    "category" TEXT NOT NULL,
    "icon" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "docsUrl" TEXT,
    "lastTestedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "usageCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ServiceItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServiceItemAudit" (
    "id" TEXT NOT NULL,
    "serviceItemId" TEXT NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "previousValue" JSONB,
    "newValue" JSONB,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServiceItemAudit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ServiceItem_category_isActive_sortOrder_idx" ON "ServiceItem"("category", "isActive", "sortOrder");
CREATE INDEX "ServiceItem_kind_isActive_idx" ON "ServiceItem"("kind", "isActive");

-- CreateIndex
CREATE INDEX "ServiceItemAudit_serviceItemId_createdAt_idx" ON "ServiceItemAudit"("serviceItemId", "createdAt");
CREATE INDEX "ServiceItemAudit_createdAt_idx" ON "ServiceItemAudit"("createdAt");

-- AddForeignKey
ALTER TABLE "ServiceItemAudit" ADD CONSTRAINT "ServiceItemAudit_serviceItemId_fkey" FOREIGN KEY ("serviceItemId") REFERENCES "ServiceItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
