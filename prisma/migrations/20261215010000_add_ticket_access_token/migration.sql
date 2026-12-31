ALTER TABLE "Order" ADD COLUMN "ticketAccessTokenHash" CHAR(64);
CREATE UNIQUE INDEX "Order_ticketAccessTokenHash_key" ON "Order"("ticketAccessTokenHash");
