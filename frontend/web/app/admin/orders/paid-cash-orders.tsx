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
};

function amount(value: number, currency: string) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency, maximumFractionDigits: 0 }).format(value);
}

export function PaidCashOrders({ orders: initialOrders }: { orders: PaidCashOrder[] }) {
  const [orders] = useState(initialOrders);
  if (!orders.length) return null;

  return (
    <section className="mt-12">
      <p className="text-xs font-black uppercase tracking-[.2em] text-slate-500">Caisse · historique récent</p>
      <h2 className="mt-2 text-2xl font-black">Ventes espèces encaissées</h2>
      <p className="mt-2 text-sm leading-6 text-slate-600">Historique des ventes espèces confirmées et des montants encaissés.</p>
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
              <p className="mt-2 text-xs text-slate-500">Paiement espèces confirmé</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
