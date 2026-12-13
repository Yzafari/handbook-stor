-- CreateTable
CREATE TABLE "LinemanProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "level" INTEGER NOT NULL DEFAULT 1,
    "totalScore" INTEGER NOT NULL DEFAULT 0,
    "coins" INTEGER NOT NULL DEFAULT 0,
    "deathStreak" INTEGER NOT NULL DEFAULT 0,
    "inventory" JSONB NOT NULL,
    "equipped" JSONB NOT NULL,
    "settings" JSONB NOT NULL,
    "clientUpdatedAt" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LinemanProfile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LinemanProfile_userId_key" ON "LinemanProfile"("userId");

-- AddForeignKey
ALTER TABLE "LinemanProfile" ADD CONSTRAINT "LinemanProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
