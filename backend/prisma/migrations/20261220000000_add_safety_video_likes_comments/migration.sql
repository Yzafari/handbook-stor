-- Additive migration: per-user likes and comments on safety videos.

CREATE TABLE "SafetyVideoLike" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "videoId" TEXT NOT NULL,
    "liked" BOOLEAN NOT NULL DEFAULT true,
    "count" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SafetyVideoLike_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SafetyVideoLike_userId_videoId_key" ON "SafetyVideoLike"("userId", "videoId");
CREATE INDEX "SafetyVideoLike_videoId_idx" ON "SafetyVideoLike"("videoId");

ALTER TABLE "SafetyVideoLike" ADD CONSTRAINT "SafetyVideoLike_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "SafetyVideoComment" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "videoId" TEXT NOT NULL,
    "authorName" TEXT,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SafetyVideoComment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SafetyVideoComment_videoId_createdAt_idx" ON "SafetyVideoComment"("videoId", "createdAt");
CREATE INDEX "SafetyVideoComment_userId_idx" ON "SafetyVideoComment"("userId");

ALTER TABLE "SafetyVideoComment" ADD CONSTRAINT "SafetyVideoComment_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
