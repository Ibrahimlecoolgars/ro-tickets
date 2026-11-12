"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  enqueueOfflineOperation,
  listOfflineOperations,
  QueuedOfflineOperation,
  removeOfflineOperation,
} from "@/src/lib/offline/queue";

type TicketType = {
  id: string;
  name: string;
  price: number;
  quantity: number;
  sold: number;
  salesStart: string | null;
  salesEnd: string | null;
};
type EventOption = { id: string; title: string; currency: string; ticketTypes: TicketType[] };
type SaleResult = {
  reference: string;
  total: number;
  currency: string;
  statusUrl: string;
  ticketCount?: number;
};
type CashSalePayload = {
  requestId: string;
  eventId: string;
  cashReceived: true;
  customer: { phoneE164: string; fullName: string; email: string };
  items: Array<{ ticketTypeId: string; quantity: number }>;
};
type QueuedCashSale = QueuedOfflineOperation & { payload: CashSalePayload };

function money(value: number, currency: string) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency, maximumFractionDigits: 0 }).format(value);
}

function isCashSale(operation: QueuedOfflineOperation): operation is QueuedCashSale {
  return operation.operationType === "CASH_SALE_DRAFT" &&
    typeof operation.payload.requestId === "string" &&
    typeof operation.payload.eventId === "string" &&
    operation.payload.cashReceived === true &&
    typeof operation.payload.customer === "object" &&
    Array.isArray(operation.payload.items);
}

export function CashSaleForm({ events }: { events: EventOption[] }) {
  const [eventId, setEventId] = useState(events[0]?.id ?? "");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [received, setReceived] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [localSaved, setLocalSaved] = useState("");
  const [result, setResult] = useState<SaleResult | null>(null);
  const [queuedSales, setQueuedSales] = useState<QueuedCashSale[]>([]);
  const [syncedSales, setSyncedSales] = useState<SaleResult[]>([]);
  const [online, setOnline] = useState(true);
  const requestId = useRef<string | null>(null);
  const syncing = useRef(false);

  const selectedEvent = events.find((event) => event.id === eventId);
  const now = Date.now();
  const availableTypes = selectedEvent?.ticketTypes.filter((ticket) =>
    ticket.quantity > ticket.sold &&
    (!ticket.salesStart || new Date(ticket.salesStart).getTime() <= now) &&
    (!ticket.salesEnd || new Date(ticket.salesEnd).getTime() > now)
  ) ?? [];
  const total = useMemo(() => availableTypes.reduce(
    (sum, ticket) => sum + ticket.price * (quantities[ticket.id] ?? 0), 0
  ), [availableTypes, quantities]);

  const refreshQueue = useCallback(async () => {
    const operations = await listOfflineOperations();
    setQueuedSales(operations.filter(isCashSale));
  }, []);

  const syncQueue = useCallback(async (manual = false) => {
    if (syncing.current || !navigator.onLine) return;
    syncing.current = true;
    setOnline(true);
    try {
      const operations = (await listOfflineOperations()).filter(isCashSale);
      for (const operation of operations) {
        // Les erreurs métier ou d'autorisation nécessitent une reprise manuelle après correction.
        if (!manual && operation.manualOnly) continue;
        try {
          const response = await fetch("/api/organizer/cash-sales", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(operation.payload),
          });
          const payload = await response.json().catch(() => ({}));
          if (!response.ok) {
            const message = typeof payload.error === "string" ? payload.error : "Synchronisation refusée par le serveur.";
            await enqueueOfflineOperation({ ...operation, lastError: message, manualOnly: true });
            continue;
          }
          await removeOfflineOperation(operation.localOperationId);
          setSyncedSales((current) => [payload as SaleResult, ...current]);
        } catch {
          await enqueueOfflineOperation({ ...operation, lastError: "Connexion interrompue. Réessaie quand le réseau revient.", manualOnly: false });
          break;
        }
      }
    } catch {
      setError("La file locale est momentanément inaccessible sur cet appareil.");
    } finally {
      syncing.current = false;
      try {
        await refreshQueue();
      } catch {
        setError("Impossible de relire la file locale. Garde cette page ouverte et réessaie.");
      }
    }
  }, [refreshQueue]);

  useEffect(() => {
    setOnline(navigator.onLine);
    void refreshQueue().then(() => syncQueue(false)).catch(() => {
      setError("Impossible d’accéder à la sauvegarde locale de cet appareil.");
    });
    const onOnline = () => { setOnline(true); void syncQueue(false); };
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [refreshQueue, syncQueue]);

  function resetSaleForm() {
    setPhone("");
    setName("");
    setEmail("");
    setQuantities({});
    setReceived(false);
    requestId.current = null;
  }

  async function saveForLater(payload: CashSalePayload, message: string, manualOnly = false) {
    try {
      await enqueueOfflineOperation({
        localOperationId: payload.requestId,
        operationType: "CASH_SALE_DRAFT",
        eventId: payload.eventId,
        payload: payload as unknown as Record<string, unknown>,
        createdAt: new Date().toISOString(),
        ...(manualOnly ? { lastError: message, manualOnly: true } : {}),
      });
      await refreshQueue();
      setError("");
      setResult(null);
      setLocalSaved("Espèces reçues et vente sauvegardée sur cet appareil. Elle n’est pas encore inscrite au serveur : aucun billet valide n’est disponible avant synchronisation.");
      resetSaleForm();
    } catch {
      setError("Le serveur n’a pas confirmé la vente et la sauvegarde locale a échoué. Ne ferme pas cette page; réessaie la synchronisation avec la même référence.");
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLocalSaved("");
    if (!received || !phone.trim() || total <= 0 || busy || !selectedEvent) return;
    if (!requestId.current) requestId.current = crypto.randomUUID();
    const payload: CashSalePayload = {
      requestId: requestId.current,
      eventId,
      cashReceived: true,
      customer: { phoneE164: phone.trim(), fullName: name.trim(), email: email.trim() },
      items: availableTypes
        .filter((ticket) => (quantities[ticket.id] ?? 0) > 0)
        .map((ticket) => ({ ticketTypeId: ticket.id, quantity: quantities[ticket.id] })),
    };
    setBusy(true);
    try {
      const response = await fetch("/api/organizer/cash-sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const responsePayload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const message = typeof responsePayload.error === "string" ? responsePayload.error : "Le serveur n’a pas confirmé la vente.";
        await saveForLater(payload, message, true);
        return;
      }
      setResult(responsePayload as SaleResult);
      setLocalSaved("");
      requestId.current = null;
    } catch {
      await saveForLater(payload, "Connexion interrompue. La vente attend une synchronisation manuelle.");
    } finally {
      setBusy(false);
    }
  }

  function startNextSale() {
    setResult(null);
    setLocalSaved("");
    resetSaleForm();
  }

  const input = "mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none focus:border-violet-600";
  const label = "block text-sm font-bold";
  const eventTitle = (id: string) => events.find((event) => event.id === id)?.title ?? "Événement indisponible";

  return (
    <>
      {!online && <p role="status" className="mt-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm font-semibold text-amber-950">Hors connexion. Les nouvelles ventes confirmées en espèces seront conservées localement et devront être synchronisées avant émission des billets.</p>}

      {queuedSales.length > 0 && (
        <section className="mt-6 rounded-2xl border border-amber-300 bg-amber-50 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-black uppercase tracking-widest text-amber-800">À synchroniser · {queuedSales.length}</p>
              <p className="mt-1 text-sm text-amber-950">Ces espèces ont été déclarées reçues. Les billets ne sont pas encore actifs.</p>
            </div>
            <button type="button" onClick={() => void syncQueue(true)} disabled={!online || busy} className="rounded-xl bg-amber-900 px-4 py-3 text-sm font-black text-white disabled:opacity-50">
              Synchroniser maintenant
            </button>
          </div>
          <div className="mt-4 space-y-3">
            {queuedSales.map((sale) => (
              <article key={sale.localOperationId} className="rounded-xl border border-amber-200 bg-white p-4">
                <p className="font-bold">{eventTitle(sale.eventId)}</p>
                <p className="mt-1 text-sm text-slate-600">{sale.payload.customer.fullName || "Client"} · {sale.payload.customer.phoneE164}</p>
                <p className="mt-1 font-mono text-xs text-slate-500">Référence locale : RT-{sale.payload.requestId}</p>
                {sale.lastError && <p className="mt-2 text-sm text-red-800">{sale.lastError}</p>}
                <p className="mt-2 text-xs leading-5 text-slate-500">Brouillon conservé sur cet appareil depuis {new Date(sale.createdAt).toLocaleString("fr-FR")}.</p>
              </article>
            ))}
          </div>
          <p className="mt-4 text-xs leading-5 text-amber-950">La file contient les coordonnées du client sur cet appareil. Elle sera effacée après confirmation du serveur. Ne vide pas les données du navigateur avant synchronisation.</p>
        </section>
      )}

      {syncedSales.map((sale, index) => (
        <section key={`${sale.reference}-${index}`} className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
          <p className="font-black text-emerald-900">Vente synchronisée · {sale.reference}</p>
          <p className="mt-1 text-sm text-emerald-900">Les billets sont maintenant émis côté serveur.</p>
          <a href={sale.statusUrl} target="_blank" rel="noreferrer" className="mt-3 inline-block font-bold text-emerald-900 underline">Ouvrir les billets QR</a>
        </section>
      ))}

      {localSaved && <p role="status" className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm font-semibold leading-6 text-amber-950">{localSaved}</p>}

      {result ? (
        <section className="mt-8 rounded-3xl border border-emerald-200 bg-white p-6 shadow-sm sm:p-8">
          <p className="text-xs font-black uppercase tracking-widest text-emerald-700">Vente enregistrée par le serveur</p>
          <h2 className="mt-2 text-2xl font-black">{money(result.total, result.currency)} · espèces</h2>
          <p className="mt-2 text-sm text-slate-600">Référence : <span className="font-mono font-bold">{result.reference}</span></p>
          <p className="mt-4 text-sm text-slate-600">{result.ticketCount ?? "Tes"} billet(s) émis avec QR individuel pour cette commande.</p>
          <div className="mt-5 flex flex-wrap gap-3 print:hidden">
            <a href={result.statusUrl} target="_blank" rel="noreferrer" className="rounded-xl bg-violet-700 px-5 py-3 font-bold text-white">Ouvrir les billets QR</a>
            <button type="button" onClick={startNextSale} className="rounded-xl border border-slate-300 px-5 py-3 font-bold">Nouvelle vente</button>
          </div>
        </section>
      ) : (
        <form onSubmit={submit} className="mt-8 space-y-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div>
            <label htmlFor="cash-event" className={label}>Événement</label>
            <select id="cash-event" value={eventId} onChange={(e) => { setEventId(e.target.value); setQuantities({}); }} className={input}>
              {events.map((event) => <option key={event.id} value={event.id}>{event.title}</option>)}
            </select>
          </div>

          <section>
            <h2 className={label}>Billets</h2>
            {availableTypes.length ? (
              <div className="mt-3 space-y-3">
                {availableTypes.map((ticket) => {
                  const remaining = ticket.quantity - ticket.sold;
                  return (
                    <div key={ticket.id} className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 p-4">
                      <div><p className="font-bold">{ticket.name}</p><p className="mt-1 text-sm text-slate-600">{money(ticket.price, selectedEvent?.currency ?? "XOF")} · {remaining} restant(s)</p></div>
                      <label className="text-xs text-slate-600">Quantité
                        <select value={quantities[ticket.id] ?? 0} onChange={(e) => setQuantities((current) => ({ ...current, [ticket.id]: Number(e.target.value) }))} className="mt-1 block rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900">
                          {Array.from({ length: Math.min(remaining, 20) + 1 }, (_, count) => <option key={count} value={count}>{count}</option>)}
                        </select>
                      </label>
                    </div>
                  );
                })}
              </div>
            ) : <p className="mt-3 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Aucun tarif ouvert avec du stock disponible actuellement.</p>}
            <p className="mt-4 text-right text-xl font-black">Total : {money(total, selectedEvent?.currency ?? "XOF")}</p>
          </section>

          <section className="grid gap-4 sm:grid-cols-2">
            <label className={label}>Téléphone client (format international)
              <input className={input} type="tel" placeholder="+221771234567" value={phone} onChange={(e) => setPhone(e.target.value)} pattern="\+[1-9][0-9]{7,14}" required />
            </label>
            <label className={label}>Nom du client (facultatif)
              <input className={input} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className={`${label} sm:col-span-2`}>E-mail (facultatif)
              <input className={input} type="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
          </section>

          <label className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
            <input type="checkbox" checked={received} onChange={(e) => setReceived(e.target.checked)} className="mt-1 h-4 w-4 accent-emerald-700" />
            <span>Je confirme avoir reçu le montant de <strong>{money(total, selectedEvent?.currency ?? "XOF")}</strong> en espèces. Hors connexion, la vente restera en attente et aucun billet utilisable ne sera émis avant sa synchronisation.</span>
          </label>

          {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-800">{error}</p>}
          <button disabled={busy || !received || total <= 0} className="w-full rounded-xl bg-emerald-700 px-5 py-4 font-black text-white disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? "Enregistrement…" : "Confirmer l’encaissement et enregistrer la vente"}
          </button>
        </form>
      )}
    </>
  );
}
