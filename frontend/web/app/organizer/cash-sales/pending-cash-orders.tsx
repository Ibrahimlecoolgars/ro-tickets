"use client";

import Link from "next/link";
import { useState } from "react";
import { apiFetch, apiPath } from "@/lib/api-client";

type PendingOrder = {
  id: string;
  reference: string;
  total: number;
  currency: string;
  expiresAt: string | null;
  customer: { fullName: string | null; phoneE164: string } | null;
  items: Array<{ quantity: number; ticketType: { name: string; event: { title: string } } }>;
};

function money(value: number, currency: string) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency, maximumFractionDigits: 0 }).format(value);
}

export function PendingCashOrders({ orders: initialOrders }: { orders: PendingOrder[] }) {
  const [orders, setOrders] = useState(initialOrders);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");

  async function confirm(order: PendingOrder) {
    if (!window.confirm(`Confirmer que tu as reçu ${money(order.total, order.currency)} en espèces pour ${order.reference} ?`)) return;
    setBusyId(order.id);
    setError("");
    try {
      await apiFetch<{ reference: string; ticketCount?: number; alreadyPaid?: boolean }>(
        apiPath(
          "/organizer/cash-sales/confirm",
          `/organisateur/commandes-especes/${encodeURIComponent(order.id)}/confirmer`,
        ),
        {
          method: "POST",
          body: JSON.stringify({ cashReceived: true }),
        },
      );
      setOrders((current) => current.filter((item) => item.id !== order.id));
      window.location.assign(`/checkout/status?reference=${encodeURIComponent(order.reference)}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Connexion impossible.");
    } finally {
      setBusyId("");
    }
  }

  if (!orders.length) return null;
  return (
    <section className="mt-10">
      <p className="text-xs font-black uppercase tracking-[.2em] text-amber-700">Réservations en attente</p>
      <h2 className="mt-2 text-2xl font-black">Espèces à encaisser au guichet</h2>
      <p className="mt-2 text-sm leading-6 text-slate-600">Confirme uniquement après avoir réellement reçu le montant. La confirmation émet les billets et inscrit la vente dans le CRM.</p>
      {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-800">{error}</p>}
      <div className="mt-4 space-y-3">
        {orders.map((order) => (
          <article key={order.id} className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="font-mono text-sm font-bold">{order.reference}</p>
                <h3 className="mt-1 text-lg font-black">{order.items[0]?.ticketType.event.title}</h3>
                <p className="mt-1 text-sm text-slate-600">{order.customer?.fullName || "Client"} · {order.customer?.phoneE164}</p>
                <p className="mt-2 text-sm">{order.items.map((item) => `${item.quantity} × ${item.ticketType.name}`).join(" · ")}</p>
                {order.expiresAt && <p className="mt-2 text-xs text-amber-800">Expire à {new Date(order.expiresAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</p>}
              </div>
              <div className="text-right">
                <p className="text-xl font-black">{money(order.total, order.currency)}</p>
                <button type="button" onClick={() => confirm(order)} disabled={busyId === order.id} className="mt-3 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-black text-white disabled:opacity-50">
                  {busyId === order.id ? "Enregistrement…" : "Confirmer l’encaissement"}
                </button>
                <Link href={`/checkout/status?reference=${encodeURIComponent(order.reference)}`} className="mt-2 block text-xs text-slate-500 underline">Voir la commande</Link>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
