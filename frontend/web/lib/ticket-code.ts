import { createHash, createHmac } from "node:crypto";

export function createTicketCode(ticketId: string, secret: string) {
  return createHmac("sha256", secret).update(`ro-tickets:${ticketId}`).digest("base64url");
}

export function hashTicketCode(code: string) {
  return createHash("sha256").update(code, "utf8").digest("hex");
}
