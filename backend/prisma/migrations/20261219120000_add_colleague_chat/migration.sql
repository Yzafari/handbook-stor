-- Colleague chat: public group, project chat topics/attachments, closed chats.
-- Additive and re-runnable where possible.

ALTER TYPE "ConversationMemberStatus" ADD VALUE IF NOT EXISTS 'DISABLED';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ConversationKind') THEN
    CREATE TYPE "ConversationKind" AS ENUM ('PROJECT', 'PUBLIC');
  END IF;
END $$;

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "chatAlias" VARCHAR(64);
CREATE UNIQUE INDEX IF NOT EXISTS "User_chatAlias_key" ON "User"("chatAlias");

ALTER TABLE "Conversation" ADD COLUMN IF NOT EXISTS "kind" "ConversationKind" NOT NULL DEFAULT 'PROJECT';
ALTER TABLE "Conversation" ADD COLUMN IF NOT EXISTS "isClosed" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Conversation" ADD COLUMN IF NOT EXISTS "closedById" TEXT;
ALTER TABLE "Conversation" ADD COLUMN IF NOT EXISTS "closedAt" TIMESTAMP(3);
ALTER TABLE "Conversation" ALTER COLUMN "projectId" DROP NOT NULL;
CREATE INDEX IF NOT EXISTS "Conversation_kind_idx" ON "Conversation"("kind");

ALTER TABLE "ConversationMessage" ALTER COLUMN "content" DROP NOT NULL;
ALTER TABLE "ConversationMessage" ADD COLUMN IF NOT EXISTS "type" TEXT NOT NULL DEFAULT 'TEXT';
ALTER TABLE "ConversationMessage" ADD COLUMN IF NOT EXISTS "topic" VARCHAR(64);
ALTER TABLE "ConversationMessage" ADD COLUMN IF NOT EXISTS "attachments" JSONB;
ALTER TABLE "ConversationMessage" ADD COLUMN IF NOT EXISTS "mentions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "ConversationMessage" ADD COLUMN IF NOT EXISTS "metadata" JSONB;
