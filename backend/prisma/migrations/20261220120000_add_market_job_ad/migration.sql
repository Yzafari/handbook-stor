-- CreateEnum
CREATE TYPE "JobAdKind" AS ENUM ('JOB_SEEKER', 'CREDENTIAL_RENT');

-- CreateEnum
CREATE TYPE "JobAdStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "MarketJobAd" (
    "id" TEXT NOT NULL,
    "kind" "JobAdKind" NOT NULL,
    "fullName" TEXT NOT NULL,
    "age" INTEGER NOT NULL,
    "city" TEXT NOT NULL,
    "education" TEXT NOT NULL,
    "technicalCert" TEXT,
    "workExperience" TEXT NOT NULL,
    "minSalary" DECIMAL(18,0),
    "minPrice" DECIMAL(18,0),
    "phone" TEXT NOT NULL,
    "status" "JobAdStatus" NOT NULL DEFAULT 'PENDING',
    "reviewNote" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketJobAd_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MarketJobAd_status_createdAt_idx" ON "MarketJobAd"("status", "createdAt");

-- CreateIndex
CREATE INDEX "MarketJobAd_kind_status_createdAt_idx" ON "MarketJobAd"("kind", "status", "createdAt");
