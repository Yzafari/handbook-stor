-- AlterEnum
ALTER TYPE "JobAdStatus" ADD VALUE 'ARCHIVED';

-- AlterTable
ALTER TABLE "MarketJobAd" ADD COLUMN     "adminEditNote" TEXT,
ADD COLUMN     "adminEdited" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "approvedBy" TEXT,
ADD COLUMN     "rejectedReason" TEXT;
