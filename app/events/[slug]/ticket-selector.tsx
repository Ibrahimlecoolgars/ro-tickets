"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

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
}: {
  slug: string;
  eventId: string;
  title: string;
  currency: string;
  tickets: TicketOption[];
}) {
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [saved, setSaved] = useState(false);
  const [inCart, setInCart] = useState(0);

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

    const cart = readCart().filter((item) => item.slug !== slug);
    cart.push({ id: eventId, slug, title, currency, tickets: selection });
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
    setInCart(selection.reduce((total, item) => total + item.quantity, 0));
    setSaved(true);
  }

  return (
    <>
      <div className="mt-7 space-y-3">
        {tickets.map((ticket) => (
          <div key={ticket.id} className="rounded-2xl border border-white/10 bg-black/15 p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-bold">{ticket.name}</p>
                <p className="mt-1 text-xs text-white/45">{ticket.remaining} disponible{ticket.remaining > 1 ? "s" : ""}</p>
                <p className="mt-2 text-sm font-black">{formatPrice(ticket.price, currency)}</p>
              </div>
              <label className="text-xs text-white/60">
                Quantité
                <select
                  aria-label={`Quantité ${ticket.name}`}
                  value={quantities[ticket.id] ?? 0}
                  onChange={(event) => {
                    setSaved(false);
                    setQuantities((current) => ({ ...current, [ticket.id]: Number(event.target.value) }));
                  }}
                  className="mt-1 block rounded-lg border border-white/15 bg-[#111326] px-3 py-2 text-sm text-white"
                >
                  {Array.from({ length: Math.min(ticket.remaining, 10) + 1 }, (_, count) => (
                    <option key={count} value={count}>{count}</option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={persistSelection}
        disabled={!Object.values(quantities).some((quantity) => quantity > 0)}
        className="mt-5 w-full rounded-full bg-orange-400 px-6 py-4 text-sm font-black text-[#171019] transition hover:bg-orange-300 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {saved ? "Sélection enregistrée" : "Enregistrer ma sélection"}
      </button>
      <p aria-live="polite" className="mt-3 text-center text-xs text-white/50">
        {saved
          ? `Sélection conservée sur cet appareil · ${inCart} billet${inCart > 1 ? "s" : ""}`
          : inCart > 0
            ? `${inCart} billet${inCart > 1 ? "s" : ""} déjà conservé${inCart > 1 ? "s" : ""} sur cet appareil`
            : "Ta sélection sera conservée sur cet appareil, même après fermeture de la page."}
      </p>
      {inCart > 0 && (
        <Link href="/checkout" className="mt-3 block text-center text-sm font-bold text-violet-200 underline underline-offset-4">
          Voir mon panier →
        </Link>
      )}
    </>
  );
}
