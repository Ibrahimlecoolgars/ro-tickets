CREATE TYPE "OrganizerWalletTopUpStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED');

CREATE TABLE "OrganizerWalletTopUp" (
  "id" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "organizerId" TEXT NOT NULL,
  "amount" INTEGER NOT NULL,
  "currency" TEXT NOT NULL,
  "status" "OrganizerWalletTopUpStatus" NOT NULL DEFAULT 'PENDING',
  "providerReference" TEXT,
  "checkoutUrl" TEXT,
  "verifiedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "OrganizerWalletTopUp_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OrganizerWalletTopUp_amount_positive" CHECK ("amount" > 0)
);

CREATE UNIQUE INDEX "OrganizerWalletTopUp_reference_key" ON "OrganizerWalletTopUp"("reference");
CREATE UNIQUE INDEX "OrganizerWalletTopUp_providerReference_key" ON "OrganizerWalletTopUp"("providerReference");
CREATE INDEX "OrganizerWalletTopUp_organizerId_createdAt_idx" ON "OrganizerWalletTopUp"("organizerId", "createdAt");
CREATE INDEX "OrganizerWalletTopUp_status_createdAt_idx" ON "OrganizerWalletTopUp"("status", "createdAt");
ALTER TABLE "OrganizerWalletTopUp" ADD CONSTRAINT "OrganizerWalletTopUp_organizerId_fkey"
  FOREIGN KEY ("organizerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
