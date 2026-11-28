-- Unified person identity foundation.
-- Existing guest customers remain independent until a verified, explicit account-linking flow is completed.
ALTER TABLE "User"
  ADD COLUMN "firstName" TEXT,
  ADD COLUMN "lastName" TEXT,
  ADD COLUMN "phoneE164" TEXT;

CREATE UNIQUE INDEX "User_phoneE164_key" ON "User"("phoneE164");

ALTER TABLE "Customer"
  ADD COLUMN "userId" TEXT;

CREATE UNIQUE INDEX "Customer_userId_key" ON "Customer"("userId");

ALTER TABLE "Customer"
  ADD CONSTRAINT "Customer_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
