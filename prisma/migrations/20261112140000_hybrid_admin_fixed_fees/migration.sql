-- Hybrid administration + fixed per-ticket organizer fee ledger.
CREATE TYPE "AdminPermissionCode" AS ENUM (
  'EVENTS_REVIEW', 'EVENTS_MANAGE', 'USERS_MANAGE', 'ORGANIZERS_MANAGE',
  'FINANCE_VIEW', 'REFUNDS_MANAGE', 'PAYMENTS_VIEW', 'REPORTS_VIEW',
  'SUPPORT_MANAGE', 'SETTINGS_MANAGE'
);
CREATE TYPE "PlatformLedgerEntryType" AS ENUM ('CHARGE', 'REVERSAL');

ALTER TABLE "User" ADD COLUMN "isSuperAdmin" BOOLEAN NOT NULL DEFAULT false;

-- Bootstrap exactly one owner account: the oldest existing ADMIN.
-- Additional ADMIN accounts remain delegated and receive no permissions by default.
UPDATE "User"
SET "isSuperAdmin" = true
WHERE "id" = (
  SELECT "id" FROM "User"
  WHERE "role" = 'ADMIN'
  ORDER BY "createdAt" ASC, "id" ASC
  LIMIT 1
);

CREATE TABLE "AdminPermission" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "permission" "AdminPermissionCode" NOT NULL,
  "grantedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revokedAt" TIMESTAMP(3),
  CONSTRAINT "AdminPermission_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AdminPermission_userId_permission_key" ON "AdminPermission"("userId", "permission");
CREATE INDEX "AdminPermission_permission_revokedAt_idx" ON "AdminPermission"("permission", "revokedAt");
ALTER TABLE "AdminPermission" ADD CONSTRAINT "AdminPermission_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AdminPermission" ADD CONSTRAINT "AdminPermission_grantedById_fkey"
  FOREIGN KEY ("grantedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "AdminInvitation" (
  "id" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "permissions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "invitedById" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "acceptedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AdminInvitation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AdminInvitation_tokenHash_key" ON "AdminInvitation"("tokenHash");
CREATE INDEX "AdminInvitation_email_acceptedAt_idx" ON "AdminInvitation"("email", "acceptedAt");
CREATE INDEX "AdminInvitation_expiresAt_idx" ON "AdminInvitation"("expiresAt");
ALTER TABLE "AdminInvitation" ADD CONSTRAINT "AdminInvitation_invitedById_fkey"
  FOREIGN KEY ("invitedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "PlatformFeeSetting" (
  "id" TEXT NOT NULL,
  "currency" TEXT NOT NULL,
  "amountPerTicket" INTEGER NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT false,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PlatformFeeSetting_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PlatformFeeSetting_currency_key" ON "PlatformFeeSetting"("currency");

CREATE TABLE "PlatformLedgerEntry" (
  "id" TEXT NOT NULL,
  "type" "PlatformLedgerEntryType" NOT NULL,
  "orderId" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "organizerId" TEXT NOT NULL,
  "ticketCount" INTEGER NOT NULL,
  "feePerTicket" INTEGER NOT NULL,
  "amount" INTEGER NOT NULL,
  "currency" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PlatformLedgerEntry_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PlatformLedgerEntry_idempotencyKey_key" ON "PlatformLedgerEntry"("idempotencyKey");
CREATE INDEX "PlatformLedgerEntry_organizerId_createdAt_idx" ON "PlatformLedgerEntry"("organizerId", "createdAt");
CREATE INDEX "PlatformLedgerEntry_eventId_createdAt_idx" ON "PlatformLedgerEntry"("eventId", "createdAt");
CREATE INDEX "PlatformLedgerEntry_orderId_type_idx" ON "PlatformLedgerEntry"("orderId", "type");
ALTER TABLE "PlatformLedgerEntry" ADD CONSTRAINT "PlatformLedgerEntry_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PlatformLedgerEntry" ADD CONSTRAINT "PlatformLedgerEntry_eventId_fkey"
  FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PlatformLedgerEntry" ADD CONSTRAINT "PlatformLedgerEntry_organizerId_fkey"
  FOREIGN KEY ("organizerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
