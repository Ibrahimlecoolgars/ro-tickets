import { z } from "zod";

const schemaOperation = z.object({
  localOperationId: z.string().uuid(),
  eventId: z.string().min(1).max(128),
  payload: z.object({
    ticketCodeHash: z.string().regex(/^[a-f0-9]{64}$/),
  }).strict(),
}).strict();

export const schemaLotSynchronisation = z.object({
  operations: z.array(schemaOperation).min(1).max(100),
}).strict();

export function validerLotSynchronisation(body: unknown, eventIdAppareil: string) {
  const validation = schemaLotSynchronisation.safeParse(body);
  if (!validation.success) return { success: false as const };

  const operations = validation.data.operations;
  if (
    operations.some((operation) => operation.eventId !== eventIdAppareil) ||
    new Set(operations.map((operation) => operation.localOperationId)).size !== operations.length
  ) {
    return { success: false as const };
  }

  return { success: true as const, operations };
}
