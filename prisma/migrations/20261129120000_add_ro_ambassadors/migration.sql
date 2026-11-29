-- RO AMBASSADORS: event-scoped referral attribution and append-only commission accrual.
CREATE TYPE "AmbassadorStatus" AS ENUM ('ACTIVE', 'REVOKED');
CREATE TYPE "AmbassadorCommissionStatus" AS ENUM ('PENDING', 'APPROVED', 'PAID', 'VOID');

ALTER TABLE "Order" ADD COLUMN "ambassadorId" TEXT;
CREATE INDEX "Order_ambassadorId_createdAt_idx" ON "Order"("ambassadorId", "createdAt");

CREATE TABLE "EventAmbassador" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phoneE164" TEXT,
    "referralCode" TEXT NOT NULL,
    "commissionRateBps" INTEGER NOT NULL,
    "status" "AmbassadorStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    CONSTRAINT "EventAmbassador_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AmbassadorCommission" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "ambassadorId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "rateBps" INTEGER NOT NULL,
    "status" "AmbassadorCommissionStatus" NOT NULL DEFAULT 'PENDING',
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    CONSTRAINT "AmbassadorCommission_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "EventAmbassador_referralCode_key" ON "EventAmbassador"("referralCode");
CREATE INDEX "EventAmbassador_eventId_status_createdAt_idx" ON "EventAmbassador"("eventId", "status", "createdAt");
CREATE INDEX "EventAmbassador_createdById_createdAt_idx" ON "EventAmbassador"("createdById", "createdAt");
CREATE UNIQUE INDEX "AmbassadorCommission_orderId_key" ON "AmbassadorCommission"("orderId");
CREATE UNIQUE INDEX "AmbassadorCommission_idempotencyKey_key" ON "AmbassadorCommission"("idempotencyKey");
CREATE INDEX "AmbassadorCommission_eventId_status_createdAt_idx" ON "AmbassadorCommission"("eventId", "status", "createdAt");
CREATE INDEX "AmbassadorCommission_ambassadorId_status_createdAt_idx" ON "AmbassadorCommission"("ambassadorId", "status", "createdAt");

ALTER TABLE "Order" ADD CONSTRAINT "Order_ambassadorId_fkey"
  FOREIGN KEY ("ambassadorId") REFERENCES "EventAmbassador"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "EventAmbassador" ADD CONSTRAINT "EventAmbassador_eventId_fkey"
  FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EventAmbassador" ADD CONSTRAINT "EventAmbassador_createdById_fkey"
  FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AmbassadorCommission" ADD CONSTRAINT "AmbassadorCommission_eventId_fkey"
  FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AmbassadorCommission" ADD CONSTRAINT "AmbassadorCommission_ambassadorId_fkey"
  FOREIGN KEY ("ambassadorId") REFERENCES "EventAmbassador"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AmbassadorCommission" ADD CONSTRAINT "AmbassadorCommission_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
