-- Ticket close workflow: record who closed a ticket and when.
ALTER TABLE "SupportTicket"
  ADD COLUMN IF NOT EXISTS "closedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "closedById" TEXT;
