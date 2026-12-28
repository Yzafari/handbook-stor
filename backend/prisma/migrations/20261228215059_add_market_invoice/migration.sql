/*
  Warnings:

  - A unique constraint covering the columns `[trackingCode]` on the table `SupportTicket` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[identifier]` on the table `User` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `updatedAt` to the `SupportTicket` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "ActivationCodeStatus" AS ENUM ('ACTIVE', 'USED', 'EXPIRED', 'REVOKED');

-- CreateEnum
CREATE TYPE "AdminNotificationType" AS ENUM ('LoginRequest', 'TicketNew', 'TicketReply', 'Other');

-- DropIndex
DROP INDEX "MarketListing_productId_storeId_key";

-- DropIndex
DROP INDEX "MarketListing_variantId_idx";

-- AlterTable
ALTER TABLE "ConversationMessage" ALTER COLUMN "topic" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "Device" ADD COLUMN     "acceptLanguage" TEXT,
ADD COLUMN     "ipAddress" TEXT,
ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "isTrusted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "lastSeenAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "userAgent" TEXT;

-- AlterTable
ALTER TABLE "DeviceChallenge" ADD COLUMN     "maxAttempts" INTEGER NOT NULL DEFAULT 5,
ADD COLUMN     "pendingLoginId" TEXT,
ADD COLUMN     "purpose" TEXT NOT NULL DEFAULT 'OTHER';

-- AlterTable
ALTER TABLE "RefreshToken" ADD COLUMN     "deviceId" TEXT,
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'ACTIVE';

-- AlterTable
ALTER TABLE "SupportTicket" ADD COLUMN     "category" TEXT NOT NULL DEFAULT 'Other',
ADD COLUMN     "guestIdentifier" TEXT,
ADD COLUMN     "priority" TEXT NOT NULL DEFAULT 'Normal',
ADD COLUMN     "trackingCode" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL,
ALTER COLUMN "userId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "identifier" TEXT,
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'Active',
ALTER COLUMN "chatAlias" SET DATA TYPE TEXT;

-- CreateTable
CREATE TABLE "MarketExcelFile" (
    "id" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "content" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketExcelFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketInvoice" (
    "id" SERIAL NOT NULL,
    "orderId" TEXT NOT NULL,
    "invoiceCode" TEXT NOT NULL,
    "systemUid" TEXT NOT NULL,
    "jalaliDate" TEXT NOT NULL,
    "time" TEXT NOT NULL,
    "subtotalToman" INTEGER NOT NULL,
    "discountToman" INTEGER NOT NULL DEFAULT 0,
    "vatToman" INTEGER NOT NULL DEFAULT 0,
    "shippingToman" INTEGER NOT NULL DEFAULT 0,
    "totalToman" INTEGER NOT NULL,
    "totalTomanWords" TEXT NOT NULL,
    "paymentStatus" TEXT NOT NULL,
    "paymentMethod" TEXT,
    "paymentReference" TEXT,
    "paidAtJalali" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketInvoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketCompanySettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "companyName" TEXT NOT NULL DEFAULT 'نرم‌افزار هندبوک توزیع',
    "address" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "website" TEXT,
    "nationalId" TEXT,
    "economicCode" TEXT,
    "supportPhone" TEXT,
    "vatRate" INTEGER NOT NULL DEFAULT 0,
    "defaultTerms" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketCompanySettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportTicketMessage" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "senderType" TEXT NOT NULL DEFAULT 'User',
    "senderId" TEXT,
    "message" TEXT NOT NULL,
    "attachments" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMP(3),

    CONSTRAINT "SupportTicketMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PushCooldown" (
    "key" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PushCooldown_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "RecoveryCode" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "usedAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "lockedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecoveryCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivationCode" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "userId" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "status" "ActivationCodeStatus" NOT NULL DEFAULT 'ACTIVE',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "lockedAt" TIMESTAMP(3),
    "createdByAdminId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivationCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PendingLogin" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "installationId" TEXT NOT NULL,
    "publicKey" TEXT,
    "platform" TEXT,
    "model" TEXT,
    "osVersion" TEXT,
    "appVersion" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "status" "PendingLoginStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "PendingLogin_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminNotification" (
    "id" TEXT NOT NULL,
    "pendingLoginId" TEXT,
    "type" "AdminNotificationType" NOT NULL DEFAULT 'Other',
    "payload" JSONB,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMP(3),

    CONSTRAINT "AdminNotification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MarketInvoice_orderId_key" ON "MarketInvoice"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "MarketInvoice_invoiceCode_key" ON "MarketInvoice"("invoiceCode");

-- CreateIndex
CREATE UNIQUE INDEX "MarketInvoice_systemUid_key" ON "MarketInvoice"("systemUid");

-- CreateIndex
CREATE INDEX "SupportTicketMessage_ticketId_createdAt_idx" ON "SupportTicketMessage"("ticketId", "createdAt");

-- CreateIndex
CREATE INDEX "PushCooldown_expiresAt_idx" ON "PushCooldown"("expiresAt");

-- CreateIndex
CREATE INDEX "PushCooldown_key_expiresAt_idx" ON "PushCooldown"("key", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "RecoveryCode_codeHash_key" ON "RecoveryCode"("codeHash");

-- CreateIndex
CREATE INDEX "RecoveryCode_userId_idx" ON "RecoveryCode"("userId");

-- CreateIndex
CREATE INDEX "RecoveryCode_expiresAt_idx" ON "RecoveryCode"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "ActivationCode_code_key" ON "ActivationCode"("code");

-- CreateIndex
CREATE INDEX "ActivationCode_status_expiresAt_idx" ON "ActivationCode"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "ActivationCode_userId_idx" ON "ActivationCode"("userId");

-- CreateIndex
CREATE INDEX "PendingLogin_userId_status_idx" ON "PendingLogin"("userId", "status");

-- CreateIndex
CREATE INDEX "PendingLogin_userId_status_expiresAt_idx" ON "PendingLogin"("userId", "status", "expiresAt");

-- CreateIndex
CREATE INDEX "PendingLogin_installationId_idx" ON "PendingLogin"("installationId");

-- CreateIndex
CREATE INDEX "PendingLogin_expiresAt_idx" ON "PendingLogin"("expiresAt");

-- CreateIndex
CREATE INDEX "AdminNotification_pendingLoginId_idx" ON "AdminNotification"("pendingLoginId");

-- CreateIndex
CREATE INDEX "AdminNotification_type_sentAt_idx" ON "AdminNotification"("type", "sentAt");

-- CreateIndex
CREATE INDEX "DeviceChallenge_userId_platform_installationId_idx" ON "DeviceChallenge"("userId", "platform", "installationId");

-- CreateIndex
CREATE INDEX "DeviceChallenge_installationId_idx" ON "DeviceChallenge"("installationId");

-- CreateIndex
CREATE INDEX "DeviceChallenge_pendingLoginId_idx" ON "DeviceChallenge"("pendingLoginId");

-- CreateIndex
CREATE INDEX "DeviceChallenge_purpose_expiresAt_idx" ON "DeviceChallenge"("purpose", "expiresAt");

-- CreateIndex
CREATE INDEX "DeviceChallenge_verifiedAt_idx" ON "DeviceChallenge"("verifiedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SupportTicket_trackingCode_key" ON "SupportTicket"("trackingCode");

-- CreateIndex
CREATE INDEX "SupportTicket_trackingCode_idx" ON "SupportTicket"("trackingCode");

-- CreateIndex
CREATE UNIQUE INDEX "User_identifier_key" ON "User"("identifier");

-- AddForeignKey
ALTER TABLE "MarketInvoice" ADD CONSTRAINT "MarketInvoice_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "MarketOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportTicketMessage" ADD CONSTRAINT "SupportTicketMessage_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "SupportTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecoveryCode" ADD CONSTRAINT "RecoveryCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivationCode" ADD CONSTRAINT "ActivationCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PendingLogin" ADD CONSTRAINT "PendingLogin_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdminNotification" ADD CONSTRAINT "AdminNotification_pendingLoginId_fkey" FOREIGN KEY ("pendingLoginId") REFERENCES "PendingLogin"("id") ON DELETE SET NULL ON UPDATE CASCADE;
