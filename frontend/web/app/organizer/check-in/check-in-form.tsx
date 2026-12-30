"use client";

import { ModernSelect } from "@/components/ui/modern-select";
import { ApiFetchError, apiFetch, apiPath } from "@/lib/api-client";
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

type PhoneCountry = { code: string; name: string; dial: string; flag: string };
const PHONE_COUNTRIES: PhoneCountry[] = [
  { code: "SN", name: "Sénégal", dial: "+221", flag: "🇸🇳" },
  { code: "GN", name: "Guinée", dial: "+224", flag: "🇬🇳" },
  { code: "CI", name: "Côte d’Ivoire", dial: "+225", flag: "🇨🇮" },
  { code: "ML", name: "Mali", dial: "+223", flag: "🇲🇱" },
  { code: "GM", name: "Gambie", dial: "+220", flag: "🇬🇲" },
  { code: "MR", name: "Mauritanie", dial: "+222", flag: "🇲🇷" },
  { code: "BF", name: "Burkina Faso", dial: "+226", flag: "🇧🇫" },
  { code: "NE", name: "Niger", dial: "+227", flag: "🇳🇪" },
  { code: "TG", name: "Togo", dial: "+228", flag: "🇹🇬" },
  { code: "BJ", name: "Bénin", dial: "+229", flag: "🇧🇯" },
  { code: "NG", name: "Nigeria", dial: "+234", flag: "🇳🇬" },
  { code: "GH", name: "Ghana", dial: "+233", flag: "🇬🇭" },
  { code: "LR", name: "Liberia", dial: "+231", flag: "🇱🇷" },
  { code: "SL", name: "Sierra Leone", dial: "+232", flag: "🇸🇱" },
  { code: "GW", name: "Guinée-Bissau", dial: "+245", flag: "🇬🇼" },
  { code: "FR", name: "France", dial: "+33", flag: "🇫🇷" },
  { code: "US", name: "États-Unis", dial: "+1", flag: "🇺🇸" },
  { code: "GB", name: "Royaume-Uni", dial: "+44", flag: "🇬🇧" },
  { code: "MA", name: "Maroc", dial: "+212", flag: "🇲🇦" },
  { code: "CM", name: "Cameroun", dial: "+237", flag: "🇨🇲" },
];

type EventOption = { id: string; title: string; city: string; startsAt: string };
type Outcome = { ok: boolean; message: string; checkedInAt?: string; provisional?: boolean };
type PhoneTicket = { id: string; status: string; checkedInAt: string | null; ticketType: string; reference: string; customerName: string };
type DeviceListItem = { id: string; eventId: string | null; label: string; lastSyncAt: string | null; createdAt: string };
type QueuedCheckIn = QueuedOfflineOperation & { payload: { deviceId: string; ticketCodeHash: string } };

function isCheckIn(operation: QueuedOfflineOperation): operation is QueuedCheckIn {
  return operation.operationType === "CHECK_IN" &&
    typeof operation.payload.deviceId === "string" &&
    typeof operation.payload.ticketCodeHash === "string";
}

function normalizePhoneInput(raw: string, selectedCountry: PhoneCountry) {
  const trimmed = raw.trim();
  const international = trimmed.startsWith("+") || trimmed.startsWith("00");
  if (international) {
    const digits = trimmed.replace(/\D/g, "").replace(/^00/, "");
    const country = [...PHONE_COUNTRIES].sort((a, b) => b.dial.length - a.dial.length)
      .find((item) => digits.startsWith(item.dial.slice(1)));
    if (country) return { countryCode: country.code, local: digits.slice(country.dial.length - 1) };
  }
  let local = trimmed.replace(/\D/g, "");
  const dialDigits = selectedCountry.dial.slice(1);
  if (local.startsWith(dialDigits) && local.length > 9) local = local.slice(dialDigits.length);
  if (local.startsWith("0") && local.length > 9) local = local.slice(1);
  return { countryCode: selectedCountry.code, local };
}

async function hashToken(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function CheckInForm({ events }: { events: EventOption[] }) {
  const [eventId, setEventId] = useState(events[0]?.id ?? "");
  const [token, setToken] = useState("");
  const [mode, setMode] = useState<"QR" | "PHONE">("QR");
  const [phone, setPhone] = useState("");
  const [phoneCountry, setPhoneCountry] = useState("SN");
  const [phoneTickets, setPhoneTickets] = useState<PhoneTicket[]>([]);
  const [phoneSearched, setPhoneSearched] = useState(false);
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [phoneMessage, setPhoneMessage] = useState("");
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
    try {
      const payload = await apiFetch<{ devices: DeviceListItem[] }>(apiPath(
        "/organizer/offline/devices", "/organisateur/hors-ligne/devices",
      ), { cache: "no-store" });
      if (Array.isArray(payload.devices)) setDevices(payload.devices);
    } catch { /* La liste sera rechargée à la prochaine reconnexion. */ }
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
          const payload = await apiFetch<{ results: Array<{ localOperationId: string; status: string; message?: string }> }>(
            apiPath("/organizer/offline/sync", "/organisateur/hors-ligne/sync"),
            {
              method: "POST",
              headers: { "Content-Type": "application/json", "x-ro-device-key": device.deviceKey },
              body: JSON.stringify({ operations: group.map((operation) => ({
                localOperationId: operation.localOperationId,
                eventId: operation.eventId,
                payload: { ticketCodeHash: operation.payload.ticketCodeHash },
              })) }),
            },
          );
          if (!Array.isArray(payload.results)) throw new Error("Synchronisation refusée par le serveur.");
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
        } catch (cause) {
          const permanentClientError = cause instanceof ApiFetchError && cause.status >= 400 && cause.status < 500 && ![408, 425, 429].includes(cause.status);
          const message = cause instanceof Error
            ? cause.message
            : "Connexion interrompue. Le contrôle local reste conservé.";
          if (cause instanceof ApiFetchError && cause.status === 403) {
            await removeOfflineDevice(group[0].eventId, device.deviceId);
            setOfflineDevice(null);
            setOfflineManifest(null);
            setOfflineMode(false);
            setOfflineMessage("Appareil révoqué ou accès retiré. Clé et manifeste locaux effacés; les contrôles en attente restent à examiner.");
          }
          for (const operation of group) {
            await enqueueOfflineOperation({
              ...operation,
              lastError: message,
              // Ne pas boucler sur un appareil révoqué, une session expirée ou un accès retiré.
              manualOnly: permanentClientError,
            });
          }
          if (!permanentClientError) break;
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
        const payload = await apiFetch<{ device: { id: string; eventId: string; label: string; createdAt: string }; deviceKey: string }>(
          apiPath("/organizer/offline/devices", "/organisateur/hors-ligne/devices"),
          { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ eventId, label }) },
        );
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
        const page = await apiFetch<{ generatedAt: string; expiresAt: string; eventTitle?: string; tickets: string[]; nextCursor: string | null }>(
          `${apiPath("/organizer/offline/manifest", "/organisateur/hors-ligne/manifest")}?${query}`,
          { headers: { "x-ro-device-key": device.deviceKey }, cache: "no-store" },
        );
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
      await apiFetch(apiPath(
        `/organizer/offline/devices/${encodeURIComponent(device.id)}`,
        `/organisateur/hors-ligne/devices/${encodeURIComponent(device.id)}`,
      ), { method: "DELETE" });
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

  async function lookupByPhone(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const country = PHONE_COUNTRIES.find((item) => item.code === phoneCountry) ?? PHONE_COUNTRIES[0];
    const normalized = normalizePhoneInput(phone, country);
    if (!eventId || normalized.local.length < 6 || phoneBusy || !online) return;
    setPhoneBusy(true);
    setPhoneMessage("");
    setPhoneTickets([]);
    setPhoneSearched(false);
    try {
      let tickets: PhoneTicket[];
      if (process.env.NEXT_PUBLIC_RO_API_URL) {
        const payload = await apiFetch<{ billets: Array<{ id: string; statut: string; controleLe: string | null; typeBillet: string; reference: string; nomAcheteur: string }> }>(
          "/organisateur/controle-billets/telephone",
          { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ eventId, phone: country.dial + normalized.local, action: "LOOKUP" }), cache: "no-store" },
        );
        tickets = payload.billets.map((billet) => ({
          id: billet.id, status: billet.statut, checkedInAt: billet.controleLe,
          ticketType: billet.typeBillet, reference: billet.reference, customerName: billet.nomAcheteur,
        }));
      } else {
        const response = await fetch("/api/organizer/check-in/phone", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ eventId, phone: country.dial + normalized.local, action: "LOOKUP" }),
          cache: "no-store",
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Recherche impossible.");
        tickets = Array.isArray(payload.tickets) ? payload.tickets as PhoneTicket[] : [];
      }
      setPhoneTickets(tickets);
      setPhoneSearched(true);
      setPhoneMessage(tickets.length ? `${tickets.length} billet(s) retrouvé(s) pour ce numéro.` : "Aucun billet payé trouvé pour ce numéro et cet événement.");
    } catch (cause) {
      setPhoneMessage(cause instanceof Error ? cause.message : "Recherche impossible.");
    } finally { setPhoneBusy(false); }
  }

  async function checkInPhoneTicket(ticket: PhoneTicket) {
    const country = PHONE_COUNTRIES.find((item) => item.code === phoneCountry) ?? PHONE_COUNTRIES[0];
    const normalized = normalizePhoneInput(phone, country);
    if (phoneBusy || !online || ticket.status !== "VALID") return;
    setPhoneBusy(true);
    setPhoneMessage("");
    try {
      let message = "Billet contrôlé avec succès.";
      if (process.env.NEXT_PUBLIC_RO_API_URL) {
        const payload = await apiFetch<{ valide: boolean; message: string; controleLe: string }>(
          "/organisateur/controle-billets/telephone",
          { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ eventId, phone: country.dial + normalized.local, ticketId: ticket.id, action: "CHECK_IN" }) },
        );
        message = payload.message || message;
        setPhoneTickets((current) => current.map((item) => item.id === ticket.id ? { ...item, status: "USED", checkedInAt: payload.controleLe ?? new Date().toISOString() } : item));
      } else {
        const response = await fetch("/api/organizer/check-in/phone", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ eventId, phone: country.dial + normalized.local, ticketId: ticket.id, action: "CHECK_IN" }),
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.message || payload.error || "Contrôle impossible.");
        message = payload.message || message;
        setPhoneTickets((current) => current.map((item) => item.id === ticket.id ? { ...item, status: "USED", checkedInAt: new Date().toISOString() } : item));
      }
      setPhoneMessage(message);
    } catch (cause) {
      setPhoneMessage(cause instanceof Error ? cause.message : "Contrôle impossible.");
      if (cause instanceof Error && cause.message.includes("déjà été contrôlé")) {
        setPhoneTickets((current) => current.map((item) => item.id === ticket.id ? { ...item, status: "USED" } : item));
      }
    } finally { setPhoneBusy(false); }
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
      let result: { code?: string; message?: string; checkedInAt?: string } = {};
      let accepted = false;
      if (process.env.NEXT_PUBLIC_RO_API_URL) {
        try {
          const payload = await apiFetch<{ valide: boolean; message: string; controleLe: string }>(
            "/organisateur/controle-billets/qr",
            { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ eventId, token: token.trim() }) },
          );
          result = { message: payload.message, checkedInAt: payload.controleLe };
          accepted = payload.valide === true;
        } catch (cause) {
          if (!(cause instanceof ApiFetchError)) throw cause;
          result = {
            code: cause.code === "BILLET_DEJA_UTILISE" ? "ALREADY_USED" : cause.code,
            message: cause.message,
          };
        }
      } else {
        const response = await fetch("/api/organizer/check-in", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ eventId, token: token.trim() }),
        });
        result = await response.json();
        accepted = response.ok;
      }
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
          <p className="mt-2 text-xs leading-5 text-slate-500">La clé d’accès et le manifeste sont conservés dans ce navigateur. Un appareil hors ligne ne reçoit pas immédiatement une révocation; reconnecte-le pour qu’elle soit appliquée. Utilise un appareil contrôlé par ton équipe et révoque-le après l’événement.</p>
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

      <div className="mt-6">
        <label htmlFor="event" className="block text-sm font-bold">Événement</label>
        <div className="mt-2"><ModernSelect value={eventId} onChange={(value) => { setEventId(value); setOutcome(null); setPhoneTickets([]); setPhoneSearched(false); setPhoneMessage(""); }} ariaLabel="Événement" options={events.map((event) => ({ value: event.id, label: event.title + " · " + event.city }))} /></div>

        <div className="mt-6 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
          <button type="button" onClick={() => setMode("QR")} className={`rounded-lg px-3 py-3 text-sm font-bold transition ${mode === "QR" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>Scanner un QR</button>
          <button type="button" onClick={() => setMode("PHONE")} className={`rounded-lg px-3 py-3 text-sm font-bold transition ${mode === "PHONE" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>Rechercher par téléphone</button>
        </div>

        {mode === "QR" ? (
          <form onSubmit={submit} className="mt-5">
            <label htmlFor="ticket-code" className="block text-sm font-bold">Code QR du billet</label>
            <input id="ticket-code" value={token} onChange={(event) => setToken(event.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={512} placeholder="Scanne le QR ou saisis son code" className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-4 font-mono text-lg outline-none focus:border-violet-600 focus:ring-2 focus:ring-violet-100" required />
            <p className="mt-2 text-xs leading-5 text-slate-500">Un scanner QR Bluetooth qui saisit le contenu comme un clavier peut être utilisé avec ce champ.</p>
            <button type="submit" disabled={busy || !token.trim()} className="mt-6 w-full rounded-full bg-violet-700 px-6 py-4 text-sm font-black text-white disabled:opacity-50">
              {busy ? "Vérification…" : online ? "Vérifier et contrôler le billet" : "Vérifier localement et enregistrer provisoirement"}
            </button>
          </form>
        ) : (
          <div className="mt-5">
            <form onSubmit={lookupByPhone}>
              <label htmlFor="buyer-phone" className="block text-sm font-bold">Numéro utilisé lors de l'achat</label>
              <div className="mt-2 flex min-w-0 items-stretch overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition focus-within:border-violet-400 focus-within:ring-4 focus-within:ring-violet-500/10">
                <div className="w-[148px] shrink-0 border-r border-slate-100 p-1.5">
                  <ModernSelect compact ariaLabel="Indicatif du pays" value={phoneCountry} onChange={setPhoneCountry} options={PHONE_COUNTRIES.map((country) => ({ value: country.code, label: country.flag + "  " + country.dial }))} className="h-full border-0 bg-slate-50 shadow-none hover:bg-slate-100 focus:ring-0" />
                </div>
                <input id="buyer-phone" type="tel" inputMode="tel" autoComplete="tel-national" value={phone} onChange={(event) => {
                  const value = event.target.value;
                  const country = PHONE_COUNTRIES.find((item) => item.code === phoneCountry) ?? PHONE_COUNTRIES[0];
                  const normalized = normalizePhoneInput(value, country);
                  if (normalized.countryCode !== phoneCountry) setPhoneCountry(normalized.countryCode);
                  setPhone(normalized.local);
                }} maxLength={24} placeholder="77 123 45 67" className="min-w-0 flex-1 bg-transparent px-4 py-4 text-base font-semibold tracking-wide text-slate-900 outline-none placeholder:font-normal placeholder:text-slate-300" required />
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs leading-5 text-slate-500">Le Sénégal 🇸🇳 (+221) est sélectionné par défaut. Un indicatif international saisi ou collé est détecté automatiquement.</p>
                <span className="rounded-full bg-violet-50 px-2.5 py-1 text-xs font-bold text-violet-700">{(PHONE_COUNTRIES.find((item) => item.code === phoneCountry) ?? PHONE_COUNTRIES[0]).dial} · {(PHONE_COUNTRIES.find((item) => item.code === phoneCountry) ?? PHONE_COUNTRIES[0]).name}</span>
              </div>
              <p className="mt-2 text-xs leading-5 text-slate-500">La recherche vérifie uniquement les billets payés de l'événement sélectionné.</p>
              <button type="submit" disabled={phoneBusy || normalizePhoneInput(phone, PHONE_COUNTRIES.find((item) => item.code === phoneCountry) ?? PHONE_COUNTRIES[0]).local.length < 6 || !online} className="mt-4 w-full rounded-xl bg-gradient-to-r from-violet-700 to-indigo-600 px-5 py-3.5 text-sm font-black text-white shadow-lg shadow-violet-700/15 transition hover:from-violet-800 hover:to-indigo-700 disabled:cursor-not-allowed disabled:opacity-50">
                {phoneBusy ? "Recherche…" : "Rechercher les achats"}
              </button>
              {!online && <p className="mt-2 text-xs font-semibold text-amber-800">La recherche par téléphone nécessite une connexion Internet. Le mode QR hors ligne reste disponible.</p>}
            </form>

            {phoneMessage && <p role="status" className={`mt-4 rounded-xl border p-3 text-sm font-bold ${phoneSearched && phoneTickets.length > 0 ? "border-emerald-200 bg-emerald-50 text-emerald-800" : phoneSearched ? "border-amber-200 bg-amber-50 text-amber-900" : phoneMessage.includes("succès") ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-slate-50 text-slate-700"}`}>{phoneMessage}</p>}
            {phoneSearched && phoneTickets.length > 0 && <div className="mt-4 space-y-3">
              {phoneTickets.map((ticket, index) => (
                <div key={ticket.id} className={`overflow-hidden rounded-2xl border bg-white p-4 shadow-sm ${ticket.status === "VALID" ? "border-emerald-200 border-l-4 border-l-emerald-500" : ticket.status === "USED" ? "border-amber-200 border-l-4 border-l-amber-500" : "border-rose-200 border-l-4 border-l-rose-500"}`}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900">{ticket.ticketType} · Billet {index + 1}</p>
                      <p className="mt-1 text-xs text-slate-500">{ticket.customerName} · Commande {ticket.reference}</p>
                    </div>
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-extrabold uppercase tracking-wide ${ticket.status === "VALID" ? "bg-emerald-100 text-emerald-800 ring-1 ring-emerald-200" : ticket.status === "USED" ? "bg-amber-100 text-amber-800 ring-1 ring-amber-200" : "bg-rose-100 text-rose-800 ring-1 ring-rose-200"}`}>
                      <span className={`h-2 w-2 rounded-full ${ticket.status === "VALID" ? "bg-emerald-500" : ticket.status === "USED" ? "bg-amber-500" : "bg-rose-500"}`} />
                      {ticket.status === "VALID" ? "Prêt à entrer" : ticket.status === "USED" ? "Déjà contrôlé" : ticket.status}
                    </span>
                  </div>
                  {ticket.checkedInAt && <p className="mt-2 text-xs text-slate-500">Contrôlé le {new Date(ticket.checkedInAt).toLocaleString("fr-FR")}</p>}
                  {ticket.status === "VALID" && <button type="button" disabled={phoneBusy} onClick={() => void checkInPhoneTicket(ticket)} className="mt-4 w-full rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white transition hover:bg-violet-800 disabled:opacity-50">Contrôler ce billet</button>}
                </div>
              ))}
            </div>}
          </div>
        )}
      </div>

      {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-800">{error}</p>}
      {outcome && <div aria-live="assertive" className={`mt-5 rounded-2xl p-5 ${outcome.ok ? (outcome.provisional ? "bg-amber-50 text-amber-950" : "bg-emerald-50 text-emerald-900") : "bg-rose-50 text-rose-900"}`}>
        <p className="text-lg font-black">{outcome.message}</p>
        {outcome.checkedInAt && <p className="mt-1 text-sm">Premier contrôle : {new Date(outcome.checkedInAt).toLocaleString("fr-FR")}</p>}
      </div>}
    </section>
  );
}
