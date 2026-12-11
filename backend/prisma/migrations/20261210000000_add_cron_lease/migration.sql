-- CreateTable
CREATE TABLE "CronLease" (
    "name" TEXT NOT NULL,
    "owner" TEXT,
    "lockedUntil" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CronLease_pkey" PRIMARY KEY ("name")
);
