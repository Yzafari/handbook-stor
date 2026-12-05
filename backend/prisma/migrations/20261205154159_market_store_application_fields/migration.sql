-- AlterTable
ALTER TABLE "MarketStore" ADD COLUMN     "description" TEXT,
ADD COLUMN     "documents" JSONB,
ADD COLUMN     "licenseNumber" TEXT,
ADD COLUMN     "managerName" TEXT,
ADD COLUMN     "needsCorrection" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "reviewNote" TEXT,
ADD COLUMN     "reviewedAt" TIMESTAMP(3),
ADD COLUMN     "reviewedById" TEXT;

CREATE SEQUENCE IF NOT EXISTS market_store_code_seq START WITH 1001 INCREMENT BY 1;
