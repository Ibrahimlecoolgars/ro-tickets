/**
 * Parse a local date/time submitted by the event form without allowing
 * JavaScript to silently normalize impossible dates such as February 31.
 * The returned Date uses the server's local timezone, matching the existing
 * event creation contract.
 *
 * @param {unknown} value
 * @returns {Date | null}
 */
export function parseLocalDateTime(value) {
  if (typeof value !== "string") return null;
  const match = /^(\\d{4})-(\\d{2})-(\\d{2})T([01]\\d|2[0-3]):([0-5]\\d)$/.exec(value);
  if (!match) return null;

  const [, yearText, monthText, dayText, hourText, minuteText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);

  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) return null;

  const parsed = new Date(0);
  parsed.setFullYear(year, month - 1, day);
  parsed.setHours(hour, minute, 0, 0);

  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day ||
    parsed.getHours() !== hour ||
    parsed.getMinutes() !== minute
  ) return null;

  return parsed;
}

/**
 * Ensure every optional ticket sales window ends no later than the event
 * begins and that its start precedes its end.
 *
 * @param {Date} eventDate
 * @param {Array<{salesStart: Date | null, salesEnd: Date | null}>} ticketTypes
 * @returns {{valid: true} | {valid: false, error: string}}
 */
export function validateTicketSalesWindows(eventDate, ticketTypes) {
  if (!(eventDate instanceof Date) || Number.isNaN(eventDate.getTime())) {
    return { valid: false, error: "La date de l’événement est invalide." };
  }

  for (const [index, tier] of ticketTypes.entries()) {
    const start = tier.salesStart;
    const end = tier.salesEnd;

    if (start && (Number.isNaN(start.getTime()) || start > eventDate)) {
      return {
        valid: false,
        error: `Le début des ventes du tarif ${index + 1} doit précéder le début de l’événement.`,
      };
    }

    if (end && (Number.isNaN(end.getTime()) || end > eventDate)) {
      return {
        valid: false,
        error: `La fin des ventes du tarif ${index + 1} ne peut pas dépasser le début de l’événement.`,
      };
    }

    if (start && end && start >= end) {
      return {
        valid: false,
        error: `La période de vente du tarif ${index + 1} est incohérente.`,
      };
    }
  }

  return { valid: true };
}
