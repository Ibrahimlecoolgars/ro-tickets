"use client";

import { useState } from "react";

type PaidCashOrder = {
  id: string;
  reference: string;
  total: number;
  currency: string;
  customer: { fullName: string | null; phoneE164: string } | null;
  eventTitle: string;
  startsAt: string;
  ticketCount: number;
  allTicketsValid: boolean;
};

function amount(value: number, currency: string) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency, maximumFractionDigits: 0 }).format(value);
}

export function PaidCashOrders({ orders: initialOrders }: { orders: PaidCashOrder[] }) {
  const [orders, setOrders] = useState(initialOrders);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  async function refund(order: PaidCashOrder) {
    if (!window.confirm(`Confirme que tu as physiquement rendu ${amount(order.total, order.currency)} pour la commande ${order.reference}.`)) return;
    const reason = window.prompt("Motif du remboursement (5 caractères minimum) :");
    if (reason === null) return;
    if (reason.trim().length < 5) { setError("Saisis un motif d’au moins 5 caractères."); return; }
    setBusy(order.id);
    setError("");
    try {
      const response = await fetch("/api/admin/orders/refund-cash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id, reason: reason.trim(), cashReturned: true }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Remboursement refusé.");
      setOrders((current) => current.filter((item) => item.id !== order.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Remboursement impossible.");
    } finally {
      setBusy("");
    }
  }
  if (!orders.length) return null;

  return (
    <section className="mt-12">
      <p className="text-xs font-black uppercase tracking-[.2em] text-slate-500">Caisse · historique récent</p>
      <h2 className="mt-2 text-2xl font-black">Ventes espèces encaissées</h2>
      <p className="mt-2 text-sm leading-6 text-slate-600">Un administrateur peut enregistrer un remboursement en espèces si l’événement n’a pas commencé et qu’aucun billet n’a été utilisé. Le retour physique du montant doit précéder cette action.</p>
      {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-800">{error}</p>}
      <div className="mt-4 space-y-3">
        {orders.map((order) => (
          <article key={order.id} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5">
            <div>
              <p className="font-mono text-sm font-bold">{order.reference}</p>
              <p className="mt-1 font-bold">{order.eventTitle}</p>
              <p className="mt-1 text-sm text-slate-600">{order.customer?.fullName || "Client"} · {order.customer?.phoneE164}</p>
              <p className="mt-1 text-xs text-slate-500">{order.ticketCount} billet(s) · événement le {new Date(order.startsAt).toLocaleDateString("fr-FR")}</p>
            </div>
            <div className="text-right">
              <p className="font-black">{amount(order.total, order.currency)}</p>
              {order.allTicketsValid ? (
                <button type="button" disabled={busy === order.id} onClick={() => refund(order)} className="mt-2 rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-700 disabled:opacity-50">
                  {busy === order.id ? "Enregistrement…" : "Enregistrer le remboursement cash"}
                </button>
              ) : <p className="mt-2 text-xs text-slate-500">Non remboursable ici : billet contrôlé ou indisponible</p>}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
