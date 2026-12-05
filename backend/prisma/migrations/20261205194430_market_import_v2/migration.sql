-- CreateEnum
CREATE TYPE "MarketImportStatus" AS ENUM ('RUNNING', 'SUCCEEDED', 'PARTIAL', 'FAILED', 'SKIPPED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "MarketListingStatus" ADD VALUE 'UNAVAILABLE';
ALTER TYPE "MarketListingStatus" ADD VALUE 'HIDDEN';

-- AlterTable
ALTER TABLE "MarketProduct" ADD COLUMN     "hasAvailable" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "ownerStoreId" TEXT;

-- CreateTable
CREATE TABLE "MarketImportJob" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileHash" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "status" "MarketImportStatus" NOT NULL DEFAULT 'RUNNING',
    "dryRun" BOOLEAN NOT NULL DEFAULT false,
    "scopeStoreId" TEXT,
    "startedById" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "summary" JSONB,
    "errorCount" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "MarketImportJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketImportError" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "sheet" TEXT,
    "row" INTEGER,
    "column" TEXT,
    "code" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketImportError_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketStoreFile" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileHash" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "content" BYTEA,
    "reportContent" BYTEA,
    "reportJobId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketStoreFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MarketImportJob_startedAt_idx" ON "MarketImportJob"("startedAt");

-- CreateIndex
CREATE INDEX "MarketImportJob_fileHash_idx" ON "MarketImportJob"("fileHash");

-- CreateIndex
CREATE INDEX "MarketImportJob_scopeStoreId_idx" ON "MarketImportJob"("scopeStoreId");

-- CreateIndex
CREATE INDEX "MarketImportError_jobId_idx" ON "MarketImportError"("jobId");

-- CreateIndex
CREATE UNIQUE INDEX "MarketStoreFile_storeId_key" ON "MarketStoreFile"("storeId");

-- CreateIndex
CREATE INDEX "MarketProduct_hasAvailable_idx" ON "MarketProduct"("hasAvailable");

-- AddForeignKey
ALTER TABLE "MarketImportError" ADD CONSTRAINT "MarketImportError_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "MarketImportJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketStoreFile" ADD CONSTRAINT "MarketStoreFile_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "MarketStore"("id") ON DELETE CASCADE ON UPDATE CASCADE;
