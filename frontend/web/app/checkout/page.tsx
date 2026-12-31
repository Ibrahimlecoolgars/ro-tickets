"use client";

import { apiFetch } from "@/lib/api-client";

import Link from "next/link";
import { useEffect, useState } from "react";

type CartEvent = {
  id: string;
  slug: string;
  title: string;
  currency: string;
  ambassadorCode?: string | null;
  tickets: Array<{ id: string; name: string; price: number; quantity: number }>;
};

const CART_KEY = "ro-tickets-cart-v1";

function loadCart(): CartEvent[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(CART_KEY) ?? "[]");
    return Array.isArray(value) ? value as CartEvent[] : [];
  } catch {
    return [];
  }
}

function formatPrice(amount: number, currency: string) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
}

function PaymentForm({ event }: { event: CartEvent }) {
  const [phoneE164, setPhoneE164] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [method, setMethod] = useState<"WAVE" | "CASH">("WAVE");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function pay(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const key = "ro-tickets-checkout-" + event.slug;
    const requestData = {
      eventId: event.id,
      method,
      customer: { phoneE164, fullName, email },
      ambassadorCode: event.ambassadorCode ?? undefined,
      items: event.tickets.map((ticket) => ({ ticketTypeId: ticket.id, quantity: ticket.quantity })),
    };
    // Reuse the idempotency key only when retrying the exact same purchase intent.
    // A changed quantity, payment method or customer detail must create a new order reference.
    const fingerprint = JSON.stringify(requestData);
    let storedRequest: { fingerprint: string; requestId: string } | null = null;
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && "fingerprint" in parsed && "requestId" in parsed &&
            typeof parsed.fingerprint === "string" && typeof parsed.requestId === "string") {
          storedRequest = parsed as { fingerprint: string; requestId: string };
        }
      }
    } catch {
      // Corrupt local state is replaced with a fresh request identifier.
    }
    const requestId = storedRequest?.fingerprint === fingerprint
      ? storedRequest.requestId
      : crypto.randomUUID();
    localStorage.setItem(key, JSON.stringify({ fingerprint, requestId }));
    try {
      const commande = await apiFetch<{ reference: string; accessToken: string; status: string; expiresAt: string }>(
        "/commandes",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ requestId, ...requestData }),
        },
      );

      if (method === "CASH") {
        window.location.assign(`/checkout/status?reference=${encodeURIComponent(commande.reference)}&token=${encodeURIComponent(commande.accessToken)}`);
      } else {
        const paiement = await apiFetch<{ checkoutUrl: string }>(
          `/paiements/wave/${encodeURIComponent(commande.reference)}/initialiser`,
          { method: "POST" },
        );
        if (!paiement.checkoutUrl) throw new Error("Le lien de paiement Wave n’est pas disponible.");
        window.location.assign(paiement.checkoutUrl);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Connexion interrompue. Réessaie avec la même sélection.");
    } finally {
      setBusy(false);
    }
  }

  const input = "mt-2 w-full rounded-xl border border-white/15 bg-[#0b0c19] px-4 py-3 text-white outline-none focus:border-violet-400";
  return (
    <form onSubmit={pay} className="mt-5 border-t border-white/10 pt-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-semibold text-white/65">Téléphone (format international)
          <input className={input} type="tel" inputMode="tel" autoComplete="tel" placeholder="+221771234567" pattern="\+[1-9][0-9]{7,14}" title="Saisis le numéro au format international, par exemple +221771234567." required value={phoneE164} onChange={(e) => setPhoneE164(e.target.value)} />
        </label>
        <label className="text-xs font-semibold text-white/65">Nom (facultatif)
          <input className={input} maxLength={120} value={fullName} onChange={(e) => setFullName(e.target.value)} />
        </label>
        <label className="text-xs font-semibold text-white/65 sm:col-span-2">E-mail (facultatif)
          <input className={input} type="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
      </div>
      {error && <p role="alert" className="mt-4 rounded-xl bg-red-950/50 p-3 text-sm text-red-200">{error}</p>}
      <fieldset className="mt-5">
        <legend className="text-xs font-bold uppercase tracking-wide text-white/55">Mode de paiement</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <label className={`cursor-pointer rounded-xl border p-3 text-sm font-bold ${method === "WAVE" ? "border-orange-300 bg-orange-300/10" : "border-white/10"}`}>
            <input className="mr-2 accent-orange-400" type="radio" name={`payment-${event.slug}`} checked={method === "WAVE"} onChange={() => setMethod("WAVE")} />Wave
          </label>
          <label className={`cursor-pointer rounded-xl border p-3 text-sm font-bold ${method === "CASH" ? "border-emerald-300 bg-emerald-300/10" : "border-white/10"}`}>
            <input className="mr-2 accent-emerald-400" type="radio" name={`payment-${event.slug}`} checked={method === "CASH"} onChange={() => setMethod("CASH")} />Espèces au guichet
          </label>
        </div>
      </fieldset>
      <button disabled={busy} className="mt-4 w-full rounded-full bg-orange-400 px-5 py-4 text-sm font-black text-[#171019] disabled:opacity-50">
        {busy ? "Ouverture du paiement…" : method === "CASH" ? "Réserver et payer au guichet" : "Payer avec Wave"}
      </button>
      <p className="mt-3 text-xs leading-5 text-white/45">{method === "WAVE" ? "Après validation, Wave s’ouvrira directement pour confirmer le paiement. Ton billet sera affiché ici après confirmation sécurisée." : "Le stock est réservé 30 minutes. Le billet sera émis uniquement après confirmation de l’encaissement par l’organisateur."}</p>
    </form>
  );
}

export default function CheckoutPage() {
  const [cart, setCart] = useState<CartEvent[]>([]);
  useEffect(() => setCart(loadCart()), []);

  function removeEvent(slug: string) {
    const next = cart.filter((event) => event.slug !== slug);
    localStorage.setItem(CART_KEY, JSON.stringify(next));
    setCart(next);
  }

  const totalItems = cart.reduce((sum, event) => sum + event.tickets.reduce((count, ticket) => count + ticket.quantity, 0), 0);

  return (
    <main className="min-h-screen bg-[#080914] px-5 py-10 text-white sm:px-8">
      <div className="mx-auto max-w-3xl">
        <div className="flex items-center justify-between gap-4">
          <Link href="/" className="text-sm font-bold text-violet-300">← RO TICKETS</Link>
          <span className="rounded-full border border-white/10 bg-white/[.04] px-3 py-1.5 text-[9px] font-black uppercase tracking-[.16em] text-white/55">Espace public</span>
        </div>
        <p className="mt-10 text-xs font-black uppercase tracking-[.22em] text-orange-300">Finaliser mon achat · Panier conservé sur cet appareil</p>
        <h1 className="mt-3 text-4xl font-black">Ta sélection</h1>
        <p className="mt-3 text-sm leading-6 text-white/55">{totalItems} billet{totalItems > 1 ? "s" : ""} sélectionné{totalItems > 1 ? "s" : ""}. La sélection survit à une fermeture de page ou à une coupure réseau sur cet appareil.</p>

        {cart.length === 0 ? (
          <section className="mt-8 rounded-3xl border border-white/10 bg-white/[.04] p-8 text-center">
            <h2 className="text-xl font-bold">Ton panier est vide</h2>
            <p className="mt-2 text-sm text-white/55">Choisis tes billets sur une page événement; ils seront gardés ici.</p>
            <Link href="/" className="mt-5 inline-block rounded-full bg-orange-400 px-5 py-3 text-sm font-black text-[#171019]">Explorer les événements</Link>
          </section>
        ) : (
          <div className="mt-8 space-y-4">
            {cart.map((event) => (
              <section key={event.slug} className="rounded-3xl border border-white/10 bg-white/[.04] p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold">{event.title}</h2>
                    <Link href={`/events/${event.slug}`} className="mt-1 inline-block text-sm text-violet-300 underline">Revoir l’événement</Link>
                  </div>
                  <button type="button" onClick={() => removeEvent(event.slug)} className="text-sm text-white/50 underline underline-offset-4">Retirer</button>
                </div>
                <ul className="mt-5 divide-y divide-white/10">
                  {event.tickets.map((ticket) => (
                    <li key={ticket.id} className="flex justify-between gap-4 py-3 text-sm">
                      <span>{ticket.name} × {ticket.quantity}</span>
                      <span className="font-bold">{formatPrice(ticket.price * ticket.quantity, event.currency)}</span>
                    </li>
                  ))}
                </ul>
                <PaymentForm event={event} />
              </section>
            ))}
            <div className="rounded-2xl border border-amber-300/20 bg-amber-300/5 p-5 text-sm leading-6 text-amber-100/80">
              <strong className="text-amber-100">Le panier n’est pas une réservation.</strong> Le stock ne sera bloqué qu’au démarrage du paiement et sera revérifié côté serveur.
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
