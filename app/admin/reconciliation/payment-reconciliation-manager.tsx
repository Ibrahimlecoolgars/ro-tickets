"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type ReconciliationCase = {
  id: string;
  providerReference: string;
  reason: string;
  status: string;
  amount: number;
  currency: string;
  createdAt: string;
  resolvedAt: string | null;
  resolutionNote: string | null;
  payment: { provider: string; status: string; providerReference: string | null };
  order: {
    reference: string;
    status: string;
    total: number;
    currency: string;
    createdAt: string;
    customer: { fullName: string | null; phoneE164: string | null; email: string | null } | null;
  };
};

const money = (amount: number, currency: string) =>
  new Intl.NumberFormat("fr-FR", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
const date = (value: string) =>
  new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
const reasonLabels: Record<string, string> = {
  ORDER_RESERVATION_EXPIRED: "Réservation expirée",
  ORDER_NOT_PENDING: "Commande déjà clôturée",
  INVENTORY_UNAVAILABLE: "Stock indisponible",
};
const reasonLabel = (reason: string) => reasonLabels[reason] ?? reason.replaceAll("_", " ").toLowerCase();
const statusLabel: Record<string, string> = {
  OPEN: "À traiter", REFUNDING: "Remboursement en cours", REFUND_FAILED: "Échec du remboursement",
};

export function PaymentReconciliationManager() {
  const [cases, setCases] = useState<ReconciliationCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const load = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/payment-reconciliation", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Impossible de charger les dossiers.");
      setCases(data.cases ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur de chargement.");
    } finally {
      setLoading(false); setRefreshing(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  const totalsByCurrency = useMemo(() => {
    const amounts = new Map<string, number>();
    for (const item of cases) amounts.set(item.currency, (amounts.get(item.currency) ?? 0) + item.amount);
    return Array.from(amounts.entries());
  }, [cases]);

  async function act(item: ReconciliationCase, action: "REFUND" | "RESOLVE_MANUALLY") {
    if (action === "REFUND" && !window.confirm(
      `Confirmer le remboursement intégral de ${money(item.amount, item.currency)} pour la commande ${item.order.reference} via Wave ?`
    )) return;
    const note = notes[item.id]?.trim() ?? "";
    if (action === "RESOLVE_MANUALLY" && note.length < 10) {
      setError("Ajoute une note d’au moins 10 caractères pour justifier la résolution manuelle."); return;
    }
    setBusyId(item.id); setError(""); setSuccess("");
    try {
      const response = await fetch("/api/admin/payment-reconciliation", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caseId: item.id, action, ...(action === "RESOLVE_MANUALLY" ? { note } : {}) }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "L’opération a échoué.");
      setSuccess(action === "REFUND"
        ? `Remboursement Wave confirmé pour ${item.order.reference}.`
        : `Dossier ${item.order.reference} clôturé avec note.`);
      setNotes((current) => ({ ...current, [item.id]: "" }));
      await load(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur pendant le traitement.");
      await load(true);
    } finally { setBusyId(null); }
  }

  return (
    <section className="mt-8 space-y-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Dossiers ouverts</p>
          <p className="mt-2 text-3xl font-black tabular-nums">{cases.length}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Montant concerné</p>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {totalsByCurrency.length ? totalsByCurrency.map(([currency, amount]) => (
              <p key={currency} className="text-2xl font-black tabular-nums">{money(amount, currency)}</p>
            )) : <p className="text-2xl font-black">—</p>}
          </div>
          <p className="mt-1 text-xs text-slate-500">Totaux séparés par devise · jusqu’à 100 dossiers.</p>
        </div>
      </div>

      {(error || success) && <div role="status" className={`rounded-xl border px-4 py-3 text-sm font-semibold ${error ? "border-red-200 bg-red-50 text-red-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>{error || success}</div>}

      <div className="flex items-center justify-between gap-3">
        <div><h2 className="text-xl font-black">Dossiers nécessitant une action</h2><p className="mt-1 text-sm text-slate-500">Les remboursements sont intégraux et exécutés côté serveur.</p></div>
        <button type="button" onClick={() => void load(true)} disabled={refreshing}
          className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
          {refreshing ? "Actualisation…" : "Actualiser"}
        </button>
      </div>

      {loading ? <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">Chargement des dossiers…</div>
      : cases.length === 0 ? <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center"><p className="text-lg font-black">Aucun dossier en attente</p><p className="mt-2 text-sm text-slate-500">Les paiements nécessitant une réconciliation apparaîtront ici.</p></div>
      : <div className="space-y-4">{cases.map((item) => (
        <article key={item.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div><p className="text-xs font-bold uppercase tracking-wider text-slate-500">{reasonLabel(item.reason)}</p><h3 className="mt-1 text-lg font-black">{item.order.reference}</h3><p className="mt-1 text-xs text-slate-500">Signalé le {date(item.createdAt)}</p></div>
            <span className={`rounded-full px-3 py-1 text-xs font-black ${item.status === "REFUND_FAILED" ? "bg-red-100 text-red-800" : item.status === "REFUNDING" ? "bg-amber-100 text-amber-800" : "bg-violet-100 text-violet-800"}`}>{statusLabel[item.status] ?? item.status}</span>
          </div>
          <div className="grid gap-5 px-5 py-5 md:grid-cols-2">
            <div className="space-y-3 text-sm">
              <div className="flex justify-between gap-3"><span className="text-slate-500">Montant capturé</span><strong className="text-base">{money(item.amount, item.currency)}</strong></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">Client</span><strong className="text-right">{item.order.customer?.fullName || "Client non renseigné"}</strong></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">Téléphone</span><strong>{item.order.customer?.phoneE164 || "—"}</strong></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">Email</span><strong className="max-w-[60%] break-all text-right">{item.order.customer?.email || "—"}</strong></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">Commande</span><strong>{item.order.status}</strong></div>
            </div>
            <div className="space-y-3 rounded-xl bg-slate-50 p-4 text-sm">
              <div><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Référence Wave</p><p className="mt-1 break-all font-mono text-xs">{item.payment.providerReference || item.providerReference}</p></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">Paiement</span><strong>{item.payment.status}</strong></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">Créée le</span><strong>{date(item.order.createdAt)}</strong></div>
            </div>
          </div>
          {item.status === "REFUND_FAILED" && item.resolutionNote && <p className="mx-5 mb-4 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">Dernier retour : {item.resolutionNote}</p>}
          <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-4">
            <label htmlFor={`note-${item.id}`} className="block text-xs font-bold uppercase tracking-wider text-slate-600">Note de résolution manuelle (obligatoire pour clôturer sans remboursement)</label>
            <textarea id={`note-${item.id}`} rows={2} value={notes[item.id] ?? ""}
              onChange={(event) => setNotes((current) => ({ ...current, [item.id]: event.target.value }))}
              placeholder="Ex. : remboursement effectué hors plateforme, référence de transaction…"
              className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100" />
            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => void act(item, "RESOLVE_MANUALLY")} disabled={busyId === item.id || !["OPEN", "REFUND_FAILED"].includes(item.status)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50">Clôturer manuellement</button>
              <button type="button" onClick={() => void act(item, "REFUND")} disabled={busyId === item.id}
                className="rounded-xl bg-violet-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-violet-800 disabled:cursor-not-allowed disabled:opacity-50">
                {busyId === item.id ? "Traitement…" : item.status === "REFUNDING" ? "Vérifier / relancer" : "Rembourser via Wave"}
              </button>
            </div>
          </div>
        </article>
      ))}</div>}
    </section>
  );
}
