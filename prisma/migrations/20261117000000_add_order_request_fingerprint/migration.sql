-- Store a keyed digest of the checkout intent to prevent idempotency-key reuse.
ALTER TABLE "Order" ADD COLUMN "requestFingerprint" CHAR(64);
