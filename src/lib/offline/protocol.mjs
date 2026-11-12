export function isOfflineDeviceKey(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{40,60}$/.test(value);
}

export function isTicketCodeHash(value) {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}

export function validateCheckInOperations(rawOperations, eventId) {
  if (!Array.isArray(rawOperations) || rawOperations.length < 1 || rawOperations.length > 100) {
    return { ok: false, error: "La synchronisation accepte de 1 à 100 opérations." };
  }

  const seenIds = new Set();
  const operations = [];
  for (const raw of rawOperations) {
    if (!raw || typeof raw !== "object") return { ok: false, error: "Une opération est invalide." };
    const payload = raw.payload && typeof raw.payload === "object" ? raw.payload : {};
    if (
      typeof raw.localOperationId !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(raw.localOperationId) ||
      seenIds.has(raw.localOperationId) || raw.eventId !== eventId ||
      !isTicketCodeHash(payload.ticketCodeHash)
    ) return { ok: false, error: "Une opération contient des données non autorisées." };
    seenIds.add(raw.localOperationId);
    operations.push({ localOperationId: raw.localOperationId, eventId, ticketCodeHash: payload.ticketCodeHash });
  }
  return { ok: true, operations };
}
