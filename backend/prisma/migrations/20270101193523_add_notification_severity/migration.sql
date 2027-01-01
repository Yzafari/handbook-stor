-- DropIndex
DROP INDEX IF EXISTS "Notification_userId_isRead_idx";

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "severity" TEXT DEFAULT 'NORMAL';
