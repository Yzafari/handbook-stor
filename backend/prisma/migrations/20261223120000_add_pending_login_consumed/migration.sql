-- Add the terminal CONSUMED status for a pending login whose session was
-- claimed by the initiating device. Some databases already have the enum from
-- earlier manual schema pushes, so create it only when it is missing.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'PendingLoginStatus') THEN
    CREATE TYPE "PendingLoginStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'CONSUMED');
  ELSE
    ALTER TYPE "PendingLoginStatus" ADD VALUE IF NOT EXISTS 'CONSUMED';
  END IF;
END $$;
