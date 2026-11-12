"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  enqueueOfflineOperation,
  getOfflineDevice,
  getOfflineManifest,
  listOfflineOperations,
  markOfflineTicketUsed,
  OfflineDeviceCredential,
  QueuedOfflineOperation,
  rememberOfflineScan,
  reserveOfflineCheckIn,
  removeOfflineDevice,
  removeOfflineOperation,
  saveOfflineDevice,
  saveOfflineManifest,
} from "@/src/lib/offline/queue";

type EventOption = { id: string; title: string; city: string; startsAt: string };
type Outcome = { ok: boolean; message: string; checkedInAt?: string; provisional?: boolean };
type DeviceListItem = { id: string; eventId: string | null; label: string; lastSyncAt: string | null; createdAt: string };
type QueuedCheckIn = QueuedOfflineOperation & { payload: { deviceId: string; ticketCodeHash: string } };

function isCheckIn(operation: QueuedOfflineOperation): operation is QueuedCheckIn {
  return operation.operationType === "CHECK_IN" &&
    typeof operation.payload.deviceId === "string" &&
    typeof operation.payload.ticketCodeHash === "string";
}

async function hashToken(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function CheckInForm({ events }: { events: EventOption[] }) {
  const [eventId, setEventId] = useState(events[0]?.id ?? "");
  const [token, setToken] = useState("");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [busy, setBusy] = useState(false);
  const [online, setOnline] = useState(true);
  const [preparing, setPreparing] = useState(false);
  const [preparation, setPreparation] = useState("");
  const [error, setError] = useState("");
  const [devices, setDevices] = useState<DeviceListItem[]>([]);
  const [queued, setQueued] = useState<QueuedCheckIn[]>([]);
  const [syncMessages, setSyncMessages] = useState<string[]>([]);
  const syncing = useRef(false);
  const selectedEvent = events.find((event) => event.id === eventId);

  const refreshQueued = useCallback(async () => {
    const operations = await listOfflineOperations();
    setQueued(operations.filter(isCheckIn));
  }, []);

  const refreshDevices = useCallback(async () => {
    if (!navigator.onLine) return;
    const response = await fetch("/api/organizer/offline/devices", { cache: "no-store" });
    if (!response.ok) return;
    const payload = await response.json();
    if (Array.isArray(payload.devices)) setDevices(payload.devices as DeviceListItem[]);
  }, []);

  const syncOfflineQueue = useCallback(async (manual = false) => {
    if (syncing.current || !navigator.onLine) return;
    syncing.current = true;
    setOnline(true);
    try {
      const operations = (await listOfflineOperations()).filter(isCheckIn);
      const deviceIds = Array.from(new Set(operations.filter((item) => manual || !item.manualOnly).map((item) => item.payload.deviceId)));
      for (const deviceId of deviceIds) {
        const group = operations.filter((item) => item.payload.deviceId === deviceId && (manual || !item.manualOnly));
        const device = await getOfflineDevice(group[0]?.eventId ?? "");
        if (!device || device.deviceId !== deviceId) {
          for (const operation of group) {
            await enqueueOfflineOperation({ ...operation, lastError: "Clé locale introuvable. Réenregistre cet appareil après avoir résolu les contrôles en attente.", manualOnly: true });
          }
          continue;
        }
        try {
          const response = await fetch("/api/organizer/offline/sync", {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-ro-device-key": device.deviceKey },
            body: JSON.stringify({ operations: group.map((operation) => ({
              localOperationId: operation.localOperationId,
              eventId: operation.eventId,
              payload: { ticketCodeHash: operation.payload.ticketCodeHash },
            })) }),
          });
          const payload = await response.json().catch(() => ({}));
          if (!response.ok || !Array.isArray(payload.results)) {
            const message = typeof payload.error === "string" ? payload.error : "Synchronisation refusée par le serveur.";
            for (const operation of group) await enqueueOfflineOperation({ ...operation, lastError: message, manualOnly: true });
            continue;
          }
          for (const result of payload.results as Array<{ localOperationId: string; status: string; message?: string }>) {
            const operation = group.find((item) => item.localOperationId === result.localOperationId);
            if (!operation) continue;
            if (result.status === "SYNCED") {
              await markOfflineTicketUsed(deviceId, operation.payload.ticketCodeHash);
              await removeOfflineOperation(operation.localOperationId);
              setSyncMessages((current) => [`Contrôle synchronisé : ${result.message ?? "validé"}`, ...current].slice(0, 20));
            } else if (result.status === "REJECTED") {
              await enqueueOfflineOperation({ ...operation, lastError: result.message ?? "Contrôle refusé lors de la synchronisation.", manualOnly: true });
              await markOfflineTicketUsed(deviceId, operation.payload.ticketCodeHash);
              setSyncMessages((current) => [`Conflit à vérifier : ${result.message ?? "contrôle refusé"}`, ...current].slice(0, 20));
            } else {
              await enqueueOfflineOperation({ ...operation, lastError: result.message ?? "Erreur temporaire, nouvelle tentative nécessaire.", manualOnly: false });
            }
          }
        } catch {
          for (const operation of group) {
            await enqueueOfflineOperation({ ...operation, lastError: "Connexion interrompue. Le contrôle local reste conservé.", manualOnly: false });
          }
          break;
        }
      }
    } catch {
      setError("La file des contrôles locaux est inaccessible sur cet appareil.");
    } finally {
      syncing.current = false;
      try { await refreshQueued(); } catch { setError("Impossible de relire les contrôles en attente."); }
    }
  }, [refreshQueued]);

  useEffect(() => {
    setOnline(navigator.onLine);
    void refreshQueued();
    void refreshDevices();
    if (navigator.onLine) void syncOfflineQueue(false);
    const onOnline = () => { setOnline(true); void refreshDevices(); void syncOfflineQueue(false); };
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [refreshDevices, refreshQueued, syncOfflineQueue]);

  async function prepareOffline() {
    if (!eventId || !navigator.onLine || preparing) return;
    setPreparing(true);
    setError("");
    setPreparation("");
    try {
      let device: OfflineDeviceCredential | null = await getOfflineDevice(eventId);
      if (!device) {
        const label = `Appareil de contrôle · ${new Date().toLocaleDateString("fr-FR")}`;
        const response = await fetch("/api/organizer/offline/devices", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ eventId, label }),
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Impossible d’autoriser cet appareil.");
        device = {
          deviceId: payload.device.id,
          eventId: payload.device.eventId,
          deviceKey: payload.deviceKey,
          label: payload.device.label,
          createdAt: payload.device.createdAt,
        };
        await saveOfflineDevice(device);
      }

      const hashes: string[] = [];
      let cursor = "";
      let generatedAt = "";
      let expiresAt = "";
      let eventTitle = selectedEvent?.title ?? eventId;
      const cursors = new Set<string>();
      do {
        const query = new URLSearchParams({ eventId, ...(cursor ? { cursor } : {}) });
        const response = await fetch(`/api/organizer/offline/manifest?${query}`, {
          headers: { "x-ro-device-key": device.deviceKey },
          cache: "no-store",
        });
        const page = await response.json();
        if (!response.ok) throw new Error(page.error || "Téléchargement du manifeste impossible.");
        if (!generatedAt) { generatedAt = page.generatedAt; expiresAt = page.expiresAt; eventTitle = page.eventTitle || eventTitle; }
        if (!Array.isArray(page.tickets) || page.tickets.some((hash: unknown) => typeof hash !== "string" || !/^[a-f0-9]{64}$/.test(hash))) {
          throw new Error("Le manifeste reçu est invalide.");
        }
        hashes.push(...page.tickets);
        cursor = typeof page.nextCursor === "string" ? page.nextCursor : "";
        if (cursor && cursors.has(cursor)) throw new Error("La pagination du manifeste est incohérente.");
        if (cursor) cursors.add(cursor);
      } while (cursor);

      await saveOfflineManifest({ deviceId: device.deviceId, eventId, eventTitle, generatedAt, expiresAt, ticketCodeHashes: hashes });
      if (!("serviceWorker" in navigator)) throw new Error("Le cache hors ligne nécessite HTTPS ou localhost dans ce navigateur.");
      await navigator.serviceWorker.register("/offline-checkin-sw.js");
      await navigator.serviceWorker.ready;
      setPreparation(`Appareil autorisé. ${hashes.length} billet(s) téléchargé(s), manifeste valide jusqu’au ${new Date(expiresAt).toLocaleString("fr-FR")}. La page autonome hors ligne est prête.`);
      await refreshDevices();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Préparation hors ligne impossible.");
    } finally {
      setPreparing(false);
    }
  }

  async function revokeDevice(device: DeviceListItem) {
    if (queued.some((operation) => operation.payload.deviceId === device.id) &&
      !window.confirm("Des contrôles sont encore en attente pour cet appareil. Révoquer maintenant les empêchera de se synchroniser. Continuer ?")) return;
    if (!queued.some((operation) => operation.payload.deviceId === device.id) && !window.confirm(`Révoquer l’appareil « ${device.label} » ?`)) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/organizer/offline/devices/${encodeURIComponent(device.id)}`, { method: "DELETE" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Révocation impossible.");
      await removeOfflineDevice(device.eventId ?? "", device.id);
      await refreshDevices();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Révocation impossible.");
    } finally { setBusy(false); }
  }

  async function recordOfflineScan(rawToken: string) {
    const device = await getOfflineDevice(eventId);
    if (!device) throw new Error("Prépare d’abord cet appareil en ligne pour télécharger les billets autorisés.");
    const manifest = await getOfflineManifest(device.deviceId);
    if (!manifest || new Date(manifest.expiresAt).getTime() <= Date.now()) {
      throw new Error("Le manifeste est absent ou expiré. Reconnecte cet appareil pour le télécharger à nouveau.");
    }
    const ticketCodeHash = await hashToken(rawToken);
    if (!manifest.ticketCodeHashes.includes(ticketCodeHash)) {
      throw new Error("Billet déjà scanné sur cet appareil ou absent du manifeste local; vérification en ligne requise.");
    }
    const localOperationId = crypto.randomUUID();
    const reserved = await reserveOfflineCheckIn({
      localOperationId,
      operationType: "CHECK_IN",
      eventId,
      payload: { deviceId: device.deviceId, ticketCodeHash },
      createdAt: new Date().toISOString(),
    });
    if (!reserved) throw new Error("Ce billet a déjà été scanné sur cet appareil.");
    await markOfflineTicketUsed(device.deviceId, ticketCodeHash);
    await refreshQueued();
    setOutcome({ ok: true, provisional: true, message: "Billet reconnu hors connexion. Contrôle provisoire enregistré sur cet appareil; la synchronisation confirmera le statut serveur." });
    setToken("");
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!eventId || !token.trim() || busy) return;
    setBusy(true);
    setOutcome(null);
    setError("");
    try {
      if (!navigator.onLine) {
        await recordOfflineScan(token.trim());
        return;
      }
      const codeHash = await hashToken(token.trim());
      const response = await fetch("/api/organizer/check-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId, token: token.trim() }),
      });
      const result = await response.json();
      const accepted = response.ok;
      if (accepted || result.code === "ALREADY_USED") {
        const device = await getOfflineDevice(eventId);
        if (device) {
          await rememberOfflineScan(device.deviceId, eventId, codeHash);
          await markOfflineTicketUsed(device.deviceId, codeHash);
        }
      }
      setOutcome({
        ok: accepted,
        message: typeof result.message === "string" ? result.message : "Réponse invalide du serveur.",
        checkedInAt: typeof result.checkedInAt === "string" ? result.checkedInAt : undefined,
      });
      if (accepted) setToken("");
    } catch (cause) {
      setOutcome({
        ok: false,
        message: cause instanceof TypeError
          ? "Réponse serveur perdue : le contrôle peut avoir été enregistré. Reconnecte-toi et vérifie le statut avant de rescanner."
          : cause instanceof Error ? cause.message : "Contrôle impossible.",
      });
    } finally { setBusy(false); }
  }

  return (
    <section className="mt-8 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      <div className={`rounded-xl px-4 py-3 text-sm font-semibold ${online ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-950"}`} role="status">
        {online ? "En ligne · les contrôles sont confirmés immédiatement." : "Hors ligne · seuls les billets du manifeste téléchargé peuvent être reconnus; les contrôles resteront provisoires jusqu’à la synchronisation."}
      </div>

      <details className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-4 text-sm font-bold text-slate-800">
          <span>Préparer un appareil pour le contrôle hors ligne</span>
          <span className="text-violet-700">＋</span>
        </summary>
        <div className="border-t border-slate-200 bg-white p-4">
          <p className="text-sm leading-6 text-slate-600">Télécharge les empreintes des billets valides et payés de cet événement. Le manifeste expire après 24 h.</p>
          <p className="mt-2 text-xs leading-5 text-slate-500">La clé d’accès et le manifeste sont conservés dans ce navigateur. Utilise un appareil contrôlé par ton équipe et révoque-le après l’événement.</p>
          <button type="button" onClick={() => void prepareOffline()} disabled={!online || preparing || !eventId} className="mt-4 w-full rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white transition hover:bg-slate-700 disabled:opacity-50 sm:w-auto">
            {preparing ? "Téléchargement…" : "Autoriser cet appareil et télécharger"}
          </button>
          {preparation && <p className="mt-3 text-sm font-semibold text-emerald-900">{preparation} <a href="/offline-checkin.html" className="underline">Ouvrir l’écran autonome</a></p>}
        </div>
      </details>

      {devices.length > 0 && <div className="mt-4 space-y-2">
        {devices.map((device) => <div key={device.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-3 text-sm">
          <span>{device.label} · {events.find((item) => item.id === device.eventId)?.title ?? "Événement"}</span>
          <button type="button" disabled={busy} onClick={() => void revokeDevice(device)} className="font-bold text-red-700 underline disabled:opacity-50">Révoquer</button>
        </div>)}
      </div>}

      {queued.length > 0 && <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="font-bold text-amber-950">{queued.length} contrôle(s) conservé(s) sur cet appareil</p>
          <button type="button" onClick={() => void syncOfflineQueue(true)} disabled={!online || busy} className="rounded-lg bg-amber-900 px-3 py-2 text-xs font-black text-white disabled:opacity-50">Synchroniser</button>
        </div>
        <p className="mt-2 text-xs leading-5 text-amber-950">Les opérations sont envoyées une par une. Un contrôle simultané sur un autre appareil sera signalé comme conflit; le réseau ne peut pas détecter ce conflit tant que les appareils sont isolés.</p>
        {queued.filter((operation) => operation.lastError).map((operation) => <p key={operation.localOperationId} className="mt-2 text-sm text-red-800">{operation.lastError}</p>)}
      </div>}
      {syncMessages.map((message, index) => <p key={`${index}-${message}`} role="status" className="mt-3 rounded-lg bg-slate-50 p-3 text-sm">{message}</p>)}

      <form onSubmit={submit} className="mt-6">
        <label htmlFor="event" className="block text-sm font-bold">Événement</label>
        <select id="event" value={eventId} onChange={(event) => { setEventId(event.target.value); setOutcome(null); }} className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3" required>
          {events.map((event) => <option key={event.id} value={event.id}>{event.title} · {event.city}</option>)}
        </select>

        <label htmlFor="ticket-code" className="mt-6 block text-sm font-bold">Code QR du billet</label>
        <input id="ticket-code" value={token} onChange={(event) => setToken(event.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={512} placeholder="Scanne le QR ou saisis son code" className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-4 font-mono text-lg outline-none focus:border-violet-600 focus:ring-2 focus:ring-violet-100" required />
        <p className="mt-2 text-xs leading-5 text-slate-500">Un scanner QR Bluetooth qui saisit le contenu comme un clavier peut être utilisé avec ce champ.</p>

        <button type="submit" disabled={busy || !token.trim()} className="mt-6 w-full rounded-full bg-violet-700 px-6 py-4 text-sm font-black text-white disabled:opacity-50">
          {busy ? "Vérification…" : online ? "Vérifier et contrôler le billet" : "Vérifier localement et enregistrer provisoirement"}
        </button>
      </form>

      {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-800">{error}</p>}
      {outcome && <div aria-live="assertive" className={`mt-5 rounded-2xl p-5 ${outcome.ok ? (outcome.provisional ? "bg-amber-50 text-amber-950" : "bg-emerald-50 text-emerald-900") : "bg-rose-50 text-rose-900"}`}>
        <p className="text-lg font-black">{outcome.message}</p>
        {outcome.checkedInAt && <p className="mt-1 text-sm">Premier contrôle : {new Date(outcome.checkedInAt).toLocaleString("fr-FR")}</p>}
      </div>}
    </section>
  );
}
