/**
 * Single inventory rule shared by public availability and transactional sales.
 * Pending, unexpired orders are supplied as reserved units by the caller.
 */
export function calculateTicketInventory({
  quantity,
  sold,
  reserved = 0,
  salesStart = null,
  salesEnd = null,
  now = new Date(),
}) {
  for (const [name, value] of Object.entries({ quantity, sold, reserved })) {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new RangeError(`Invalid ticket inventory value: ${name}`);
    }
  }
  const timestamp = now instanceof Date ? now.getTime() : new Date(now).getTime();
  if (!Number.isFinite(timestamp)) throw new RangeError("Invalid inventory clock");

  const remaining = Math.max(0, quantity - sold - reserved);
  const startsAt = salesStart ? new Date(salesStart).getTime() : null;
  const endsAt = salesEnd ? new Date(salesEnd).getTime() : null;
  const withinSalesWindow =
    (startsAt === null || (Number.isFinite(startsAt) && startsAt <= timestamp)) &&
    (endsAt === null || (Number.isFinite(endsAt) && endsAt > timestamp));

  return {
    remaining,
    reserved,
    withinSalesWindow,
    available: remaining > 0 && withinSalesWindow,
  };
}
