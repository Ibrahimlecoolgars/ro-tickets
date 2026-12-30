"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ModernSelect } from "@/components/ui/modern-select";
import { Button } from "@/components/ui/ro-ui";

type TicketOption = {
  id: string;
  name: string;
  price: number;
  remaining: number;
};

type SavedEvent = {
  id: string;
  slug: string;
  title: string;
  currency: string;
  ambassadorCode?: string | null;
  tickets: Array<{ id: string; name: string; price: number; quantity: number }>;
};

const CART_KEY = "ro-tickets-cart-v1";

function readCart(): SavedEvent[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(CART_KEY) ?? "[]");
    return Array.isArray(value) ? value as SavedEvent[] : [];
  } catch {
    return [];
  }
}

function formatPrice(price: number, currency: string) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency, maximumFractionDigits: 0 }).format(price);
}

export function TicketSelector({
  slug,
  eventId,
  title,
  currency,
  tickets,
  referralCode,
}: {
  slug: string;
  eventId: string;
  title: string;
  currency: string;
  tickets: TicketOption[];
  referralCode?: string | null;
}) {
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [saved, setSaved] = useState(false);
  const [inCart, setInCart] = useState(0);

  const selectedTickets = tickets.filter((ticket) => (quantities[ticket.id] ?? 0) > 0);
  const selectedCount = selectedTickets.reduce((sum, ticket) => sum + Math.min(quantities[ticket.id] ?? 0, ticket.remaining), 0);
  const selectedTotal = selectedTickets.reduce((sum, ticket) => sum + ticket.price * Math.min(quantities[ticket.id] ?? 0, ticket.remaining), 0);

  useEffect(() => {
    const event = readCart().find((item) => item.slug === slug);
    if (event) {
      setQuantities(Object.fromEntries(event.tickets.map((item) => [item.id, item.quantity])));
      setInCart(event.tickets.reduce((total, item) => total + item.quantity, 0));
    }
  }, [slug]);

  function persistSelection() {
    const selection = tickets
      .filter((ticket) => (quantities[ticket.id] ?? 0) > 0)
      .map((ticket) => ({
        id: ticket.id,
        name: ticket.name,
        price: ticket.price,
        quantity: Math.min(quantities[ticket.id], ticket.remaining),
      }));
    if (!selection.length) return;

    const previous = readCart().find((item) => item.slug === slug);
    const cart = readCart().filter((item) => item.slug !== slug);
    cart.push({
      id: eventId,
      slug,
      title,
      currency,
      ambassadorCode: referralCode ?? previous?.ambassadorCode ?? null,
      tickets: selection,
    });
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
    setInCart(selection.reduce((total, item) => total + item.quantity, 0));
    setSaved(true);
  }

  return (
    <>
      <div className="mt-7 space-y-3">
        {tickets.map((ticket) => (
          <div key={ticket.id} className="rounded-2xl border border-slate-200 bg-white p-4 text-[#111326]">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-bold">{ticket.name}</p>
                <p className="mt-1 text-xs text-slate-500">{ticket.remaining} disponible{ticket.remaining > 1 ? "s" : ""}</p>
                <p className="mt-2 text-sm font-black">{formatPrice(ticket.price, currency)}</p>
              </div>
              <label className="text-xs text-slate-500">
                Quantité
                <div className="mt-1 w-24"><ModernSelect compact ariaLabel={`Quantité ${ticket.name}`} value={String(quantities[ticket.id] ?? 0)} onChange={(value) => { setSaved(false); setQuantities((current) => ({ ...current, [ticket.id]: Number(value) })); }} className="border-slate-200 bg-white text-slate-900" options={Array.from({ length: Math.min(ticket.remaining, 10) + 1 }, (_, count) => ({ value: String(count), label: String(count) }))} /></div>
              </label>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-[#111326]">
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="text-slate-500">Ta sélection</span>
          <strong className="tabular-nums">{selectedCount} billet{selectedCount > 1 ? "s" : ""}</strong>
        </div>
        <div className="mt-3 flex items-end justify-between gap-3">
          <span className="text-xs font-semibold text-slate-500">Total estimé</span>
          <strong className="text-2xl font-black tabular-nums">{formatPrice(selectedTotal, currency)}</strong>
        </div>
        <p className="mt-2 text-[11px] leading-5 text-white/40">Le montant et la disponibilité seront revérifiés au moment du paiement.</p>
      </div>
      <Button type="button" onClick={persistSelection} disabled={selectedCount === 0} variant="coral" size="lg" className="mt-4 w-full rounded-xl">
        {saved ? "✓ Panier mis à jour" : inCart > 0 ? "Mettre à jour mon panier" : "Ajouter au panier"}
      </Button>
      <p aria-live="polite" className="mt-3 text-center text-xs text-slate-500">
        {saved
          ? `Sélection conservée sur cet appareil · ${inCart} billet${inCart > 1 ? "s" : ""}`
          : inCart > 0
            ? `${inCart} billet${inCart > 1 ? "s" : ""} déjà conservé${inCart > 1 ? "s" : ""} sur cet appareil`
            : "Ta sélection sera conservée sur cet appareil, même après fermeture de la page."}
      </p>
      {inCart > 0 && (
        <Link href="/checkout" className="mt-3 block text-center text-sm font-bold text-violet-700 underline underline-offset-4">
          Voir mon panier →
        </Link>
      )}
    </>
  );
}
