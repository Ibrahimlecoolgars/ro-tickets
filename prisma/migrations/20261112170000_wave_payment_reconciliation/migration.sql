-- Preserve confirmed Wave captures when the associated order can no longer be fulfilled.
CREATE TABLE "PaymentReconciliationCase" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "providerReference" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "amount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    CONSTRAINT "PaymentReconciliationCase_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PaymentReconciliationCase_paymentId_key" ON "PaymentReconciliationCase"("paymentId");
CREATE INDEX "PaymentReconciliationCase_status_createdAt_idx" ON "PaymentReconciliationCase"("status", "createdAt");
CREATE INDEX "PaymentReconciliationCase_orderId_createdAt_idx" ON "PaymentReconciliationCase"("orderId", "createdAt");
ALTER TABLE "PaymentReconciliationCase"
ADD CONSTRAINT "PaymentReconciliationCase_paymentId_fkey"
FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PaymentReconciliationCase"
ADD CONSTRAINT "PaymentReconciliationCase_orderId_fkey"
FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
