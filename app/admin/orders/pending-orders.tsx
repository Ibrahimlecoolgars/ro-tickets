"use client";

import { useState } from "react";

type OrderItem = { quantity: number; unitPrice: number; name: string; eventTitle: string };
type PendingOrder = {
  id: string;
  reference: string;
  total: number;
  currency: string;
  expiresAt: string | null;
  provider: string;
  providerReference: string | null;
  customer: { fullName: string | null; phoneE164: string } | null;
  items: OrderItem[];
};

function formatMoney(value: number, currency: string) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency, maximumFractionDigits: 0 }).format(value);
}

export function PendingOrders({ orders: initialOrders }: { orders: PendingOrder[] }) {
  const [orders, setOrders] = useState(initialOrders);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function cancel(order: PendingOrder) {
    const reason = window.prompt(`Motif d’annulation pour ${order.reference} (5 caractères minimum) :`);
    if (reason === null) return;
    if (reason.trim().length < 5) {
      setError("Saisis un motif d’au moins 5 caractères.");
      return;
    }
    setBusy(order.id);
    setError("");
    try {
      const response = await fetch("/api/admin/orders/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id, reason: reason.trim() }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Annulation refusée.");
      setOrders((current) => current.filter((item) => item.id !== order.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Annulation impossible.");
    } finally {
      setBusy("");
    }
  }

  if (!orders.length) return <div className="mt-8 rounded-3xl border border-slate-200 bg-white p-8 text-center">Aucune commande en attente.</div>;
  return (
    <section className="mt-8">
      {error && <p role="alert" className="mb-4 rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-800">{error}</p>}
      <div className="space-y-4">
        {orders.map((order) => {
          const waveCannotBeSafelyCancelled = order.provider === "WAVE" && !order.providerReference;
          return (
            <article key={order.id} className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="font-mono text-sm font-bold">{order.reference}</p>
                  <h2 className="mt-1 text-xl font-black">{order.items[0]?.eventTitle || "Événement"}</h2>
                  <p className="mt-2 text-sm text-slate-600">{order.customer?.fullName || "Client"} · {order.customer?.phoneE164}</p>
                  <p className="mt-2 text-sm">{order.items.map((item) => `${item.quantity} × ${item.name}`).join(" · ")}</p>
                  <p className="mt-2 text-xs font-semibold uppercase text-slate-500">Paiement : {order.provider === "CASH" ? "Espèces au guichet" : "Wave"}</p>
                  {order.expiresAt && <p className="mt-1 text-xs text-slate-500">Réservation jusqu’à {new Date(order.expiresAt).toLocaleString("fr-FR")}</p>}
                  {waveCannotBeSafelyCancelled && <p className="mt-3 max-w-xl text-xs leading-5 text-amber-800">La session Wave n’a pas de référence enregistrée. Son état doit être vérifié auprès de Wave; le stock ne sera pas libéré depuis RO TICKETS.</p>}
                </div>
                <div className="text-right">
                  <p className="text-xl font-black">{formatMoney(order.total, order.currency)}</p>
                  <button type="button" onClick={() => cancel(order)} disabled={busy === order.id || waveCannotBeSafelyCancelled} className="mt-3 rounded-xl bg-red-700 px-4 py-3 text-sm font-black text-white disabled:cursor-not-allowed disabled:opacity-40">
                    {busy === order.id ? "Vérification…" : "Annuler la réservation"}
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
