// La validation réelle doit être une transaction DB atomique :
// UPDATE Ticket SET status='USED', checkedInAt=NOW()
// WHERE codeHash=? AND status='VALID'.
// Si aucune ligne n'est modifiée, refuser (inconnu, déjà utilisé ou annulé).
// Stocker uniquement un hash du jeton QR ; ne pas encoder de données personnelles dans le QR.
export type ScanResult = { ok: boolean; reason?: 'NOT_FOUND' | 'ALREADY_USED' | 'CANCELLED' };
