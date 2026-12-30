"use client";

import { apiFetch } from "@/lib/api-client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowUpRight, ShoppingBag, Trash2 } from "lucide-react";
import {
  Alert, Badge, Button, ButtonLink, Card, EmptyState, Input,
} from "@/components/ui/ro-ui";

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
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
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
    const key = \`ro-tickets-checkout-${event.slug}\`;
    let requestId = localStorage.getItem(key);
    if (!requestId) {
      requestId = crypto.randomUUID();
      localStorage.setItem(key, requestId);
    }
    try {
      const commande = await apiFetch<{ reference: string; accessToken: string; status: string; expiresAt: string }>(
        "/commandes",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            requestId,
            eventId: event.id,
            method,
            customer: { phoneE164, fullName, email },
            ambassadorCode: event.ambassadorCode ?? undefined,
            items: event.tickets.map((ticket) => ({ ticketTypeId: ticket.id, quantity: ticket.quantity })),
          }),
        },
      );

      if (method === "CASH") {
        window.location.assign(\`/checkout/status?reference=${encodeURIComponent(commande.reference)}&token=${encodeURIComponent(commande.accessToken)}\`);
      } else {
        const paiement = await apiFetch<{ checkoutUrl: string }>(
          \`/paiements/wave/${encodeURIComponent(commande.reference)}/initialiser\`,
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

  return (
    <form onSubmit={pay} className="mt-6 border-t border-slate-200 pt-6">
      <div className="mb-5">
        <p className="text-[10px] font-black uppercase tracking-[.18em] text-violet-700">Coordonnées d’achat</p>
        <h3 className="mt-2 text-lg font-black tracking-tight text-[#111326]">À qui réserver ces billets ?</h3>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-xs font-bold text-slate-600">
          Téléphone (format international)
          <Input className="mt-2" type="tel" inputMode="tel" autoComplete="tel" placeholder="+221771234567" pattern="\+[1-9][0-9]{7,14}" title="Saisis le numéro au format international, par exemple +221771234567." required value={phoneE164} onChange={(e) => setPhoneE164(e.target.value)} />
        </label>
        <label className="block text-xs font-bold text-slate-600">
          Nom <span className="font-normal text-slate-400">(facultatif)</span>
          <Input className="mt-2" maxLength={120} value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Votre nom complet" />
        </label>
        <label className="block text-xs font-bold text-slate-600 sm:col-span-2">
          E-mail <span className="font-normal text-slate-400">(facultatif)</span>
          <Input className="mt-2" type="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="vous@exemple.com" />
        </label>
      </div>

      {error ? <Alert tone="danger" className="mt-4">{error}</Alert> : null}

      <fieldset className="mt-6">
        <legend className="text-[10px] font-black uppercase tracking-[.18em] text-slate-500">Mode de paiement</legend>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className={[
            "flex cursor-pointer items-center gap-3 rounded-xl border p-4 transition",
            method === "WAVE" ? "border-violet-300 bg-violet-50 ring-2 ring-violet-100" : "border-slate-200 bg-white hover:border-slate-300",
          ].join(" ")}>
            <input className="h-4 w-4 accent-violet-700" type="radio" name={\`payment-${event.slug}\`} checked={method === "WAVE"} onChange={() => setMethod("WAVE")} />
            <span className="min-w-0">
              <span className="block text-sm font-black text-[#111326]">Wave</span>
              <span className="mt-0.5 block text-xs text-slate-500">Paiement mobile sécurisé</span>
            </span>
            {method === "WAVE" ? <Badge tone="violet" className="ml-auto">Choisi</Badge> : null}
          </label>
          <label className={[
            "flex cursor-pointer items-center gap-3 rounded-xl border p-4 transition",
            method === "CASH" ? "border-orange-300 bg-orange-50 ring-2 ring-orange-100" : "border-slate-200 bg-white hover:border-slate-300",
          ].join(" ")}>
            <input className="h-4 w-4 accent-orange-600" type="radio" name={\`payment-${event.slug}\`} checked={method === "CASH"} onChange={() => setMethod("CASH")} />
            <span className="min-w-0">
              <span className="block text-sm font-black text-[#111326]">Espèces au guichet</span>
              <span className="mt-0.5 block text-xs text-slate-500">Réservation avant règlement sur place</span>
            </span>
            {method === "CASH" ? <Badge tone="coral" className="ml-auto">Choisi</Badge> : null}
          </label>
        </div>
      </fieldset>

      <Button type="submit" loading={busy} variant={method === "CASH" ? "primary" : "coral"} size="lg" className="mt-6 w-full">
        {busy ? "Ouverture du paiement…" : method === "CASH" ? "Réserver et payer au guichet" : "Continuer avec Wave"}
        {!busy ? <ArrowUpRight size={16} aria-hidden="true" /> : null}
      </Button>
      <p className="mt-3 text-xs leading-5 text-slate-500">
        {method === "WAVE"
          ? "Après validation, Wave s’ouvrira directement pour confirmer le paiement. Ton billet sera affiché ici après confirmation sécurisée."
          : "Le stock est réservé 30 minutes. Le billet sera émis uniquement après confirmation de l’encaissement par l’organisateur."}
      </p>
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
    <main className="rt-page px-4 py-7 sm:px-6 sm:py-10">
      <div className="mx-auto max-w-4xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Link href="/" className="inline-flex min-h-10 items-center gap-2 text-sm font-bold text-violet-700 transition hover:text-violet-900">
            <ArrowLeft size={16} aria-hidden="true" /> Continuer mes découvertes
          </Link>
          <Link href="/" className="text-lg font-black tracking-[-.06em] text-[#111326]"><span className="text-violet-700">RO</span> TICKETS<span className="text-[#ff713d]">.</span></Link>
        </div>

        <div className="mt-10 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="rt-kicker">Votre réservation</p>
            <h1 className="mt-2 text-4xl font-black tracking-[-.06em] text-[#111326]">Votre panier.</h1>
            <p className="mt-3 text-sm leading-6 text-slate-500">{totalItems} billet{totalItems > 1 ? "s" : ""} sélectionné{totalItems > 1 ? "s" : ""}. Votre sélection est conservée sur cet appareil.</p>
          </div>
          <Badge tone="violet" className="px-4 py-2">{cart.length} événement{cart.length > 1 ? "s" : ""}</Badge>
        </div>

        {cart.length === 0 ? (
          <Card className="mt-8">
            <EmptyState
              icon={<ShoppingBag size={22} aria-hidden="true" />}
              title="Votre panier est vide"
              description="Choisissez vos billets sur une page événement ; votre sélection sera conservée ici."
              action={<ButtonLink href="/" variant="coral">Explorer les événements <ArrowUpRight size={16} /></ButtonLink>}
            />
          </Card>
        ) : (
          <div className="mt-8 grid gap-5">
            {cart.map((event) => (
              <Card key={event.slug} className="overflow-hidden p-5 sm:p-7">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Badge tone="violet">Événement sélectionné</Badge>
                    <h2 className="mt-3 text-xl font-black tracking-tight text-[#111326]">{event.title}</h2>
                    <Link href={\`/events/${event.slug}\`} className="mt-1 inline-flex text-xs font-semibold text-violet-700 underline underline-offset-4 hover:text-violet-900">Revoir l’événement</Link>
                  </div>
                  <Button type="button" variant="ghost" size="sm" onClick={() => removeEvent(event.slug)} className="text-rose-600 hover:bg-rose-50 hover:text-rose-700">
                    <Trash2 size={14} aria-hidden="true" /> Retirer
                  </Button>
                </div>

                <ul className="mt-5 divide-y divide-slate-100 border-y border-slate-100">
                  {event.tickets.map((ticket) => (
                    <li key={ticket.id} className="flex flex-wrap justify-between gap-3 py-3 text-sm">
                      <span className="text-slate-600">{ticket.name} <span className="font-semibold text-slate-400">× {ticket.quantity}</span></span>
                      <span className="font-bold tabular-nums text-[#111326]">{formatPrice(ticket.price * ticket.quantity, event.currency)}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-4 flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-slate-500">Sous-total de l’événement</span>
                  <strong className="text-lg font-black tabular-nums text-[#111326]">{formatPrice(event.tickets.reduce((sum, ticket) => sum + ticket.price * ticket.quantity, 0), event.currency)}</strong>
                </div>

                <PaymentForm event={event} />
              </Card>
            ))}
            <Alert tone="warning">
              <strong>Le panier n’est pas une réservation.</strong> Le stock ne sera bloqué qu’au démarrage du paiement et sera revérifié côté serveur.
            </Alert>
          </div>
        )}
      </div>
      <footer className="mx-auto mt-12 max-w-4xl border-t border-slate-200 pt-5 text-center text-[11px] text-slate-400">
        RO TICKETS · Les billets sont émis après confirmation du règlement.
      </footer>
    </main>
  );
}
