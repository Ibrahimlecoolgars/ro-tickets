-- Réserve préfinancée des commissions pour les encaissements en espèces.
CREATE TYPE "OrganizerWalletEntryType" AS ENUM ('CREDIT', 'DEBIT', 'REVERSAL');

CREATE TABLE "OrganizerWallet" (
  "id" TEXT NOT NULL,
  "organizerId" TEXT NOT NULL,
  "currency" TEXT NOT NULL,
  "balance" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "OrganizerWallet_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OrganizerWallet_balance_nonnegative" CHECK ("balance" >= 0)
);
CREATE UNIQUE INDEX "OrganizerWallet_organizerId_currency_key" ON "OrganizerWallet"("organizerId", "currency");
ALTER TABLE "OrganizerWallet" ADD CONSTRAINT "OrganizerWallet_organizerId_fkey"
  FOREIGN KEY ("organizerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "OrganizerWalletEntry" (
  "id" TEXT NOT NULL,
  "walletId" TEXT NOT NULL,
  "type" "OrganizerWalletEntryType" NOT NULL,
  "amount" INTEGER NOT NULL,
  "currency" TEXT NOT NULL,
  "orderId" TEXT,
  "idempotencyKey" TEXT NOT NULL,
  "description" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OrganizerWalletEntry_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OrganizerWalletEntry_amount_positive" CHECK ("amount" > 0)
);
CREATE UNIQUE INDEX "OrganizerWalletEntry_idempotencyKey_key" ON "OrganizerWalletEntry"("idempotencyKey");
CREATE INDEX "OrganizerWalletEntry_walletId_createdAt_idx" ON "OrganizerWalletEntry"("walletId", "createdAt");
CREATE INDEX "OrganizerWalletEntry_orderId_idx" ON "OrganizerWalletEntry"("orderId");
ALTER TABLE "OrganizerWalletEntry" ADD CONSTRAINT "OrganizerWalletEntry_walletId_fkey"
  FOREIGN KEY ("walletId") REFERENCES "OrganizerWallet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "OrganizerWalletEntry" ADD CONSTRAINT "OrganizerWalletEntry_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Historique financier append-only : les corrections passent par des contre-écritures.
CREATE FUNCTION prevent_organizer_wallet_entry_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Organizer wallet entries are append-only';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "OrganizerWalletEntry_immutable"
BEFORE UPDATE OR DELETE ON "OrganizerWalletEntry"
FOR EACH ROW EXECUTE FUNCTION prevent_organizer_wallet_entry_mutation();
