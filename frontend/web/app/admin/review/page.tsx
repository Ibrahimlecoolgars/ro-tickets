"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, CalendarDays, CheckCircle2, Clock3, XCircle } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import {
  Alert, Badge, Button, Card, EmptyState, PageHeader, StatCard, Textarea,
} from "@/components/ui/ro-ui";

type EventItem = {
  id: string;
  title: string;
  city: string;
  venue: string;
  countryCode: string;
  description: string;
  startsAt: string;
  status: string;
  ticketTypes: {
    id: string;
    name: string;
    price: number;
    quantity: number;
    sold: number;
  }[];
  organizer: {
    fullName: string;
    email: string;
  };
};

type EventStats = {
  pending: number;
  approved: number;
  rejected: number;
};

export default function ReviewPage() {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [stats, setStats] = useState<EventStats>({
    pending: 0,
    approved: 0,
    rejected: 0,
  });
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState("");

  async function loadEvents() {
    setReady(false);
    setError("");

    try {
      const data = await apiFetch<{ events: EventItem[]; stats: EventStats }>(
        "/admin/events",
        { cache: "no-store" },
      );
      setEvents(data.events);
      setStats(data.stats);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur de chargement.");
    } finally {
      setReady(true);
    }
  }

  useEffect(() => {
    loadEvents();
  }, []);

  async function reviewEvent(id: string, action: "APPROVE" | "REJECT") {
    const reason = reasons[id]?.trim() || "";

    if (action === "REJECT" && !reason) {
      setError("Indique un motif avant de refuser cet événement.");
      return;
    }

    const confirmation =
      action === "APPROVE"
        ? "Confirmer la publication de cet événement ?"
        : "Confirmer le refus de cet événement ?";

    if (!window.confirm(confirmation)) return;

    setBusyId(id);
    setError("");

    try {
      await apiFetch(\`/admin/events/${encodeURIComponent(id)}/review\`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, reason }),
      });
      await loadEvents();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Une erreur est survenue.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <main className="rt-page">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <Link href="/organizer" className="inline-flex items-center gap-2 text-xs font-bold text-violet-700 transition hover:text-violet-900">
          <ArrowLeft size={15} aria-hidden="true" /> Espace organisateur
        </Link>

        <PageHeader
          className="mt-7"
          eyebrow="RO TICKETS · Administration"
          title="Validation des événements"
          description="Vérifiez les informations communiquées par les organisateurs avant de rendre un événement public."
          action={<Badge tone="warning"><Clock3 size={13} aria-hidden="true" /> {stats.pending} en attente</Badge>}
        />

        <section aria-label="Statistiques de validation" className="mt-7 grid gap-3 sm:grid-cols-3">
          <StatCard label="En attente" value={stats.pending.toLocaleString("fr-FR")} detail="À examiner" icon={<Clock3 size={17} />} accent="coral" />
          <StatCard label="Approuvés" value={stats.approved.toLocaleString("fr-FR")} detail="Événements publiés" icon={<CheckCircle2 size={17} />} accent="lime" />
          <StatCard label="Refusés" value={stats.rejected.toLocaleString("fr-FR")} detail="Décisions enregistrées" icon={<XCircle size={17} />} accent="violet" />
        </section>

        {error ? <Alert tone="danger" className="mt-5">{error}</Alert> : null}

        {!ready ? (
          <Card className="mt-8 p-8">
            <div className="flex items-center gap-3 text-sm font-semibold text-slate-500">
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-violet-200 border-t-violet-700" aria-hidden="true" />
              Chargement des événements…
            </div>
          </Card>
        ) : events.length === 0 ? (
          <Card className="mt-8">
            <EmptyState
              icon={<CalendarDays size={22} aria-hidden="true" />}
              title="Aucun événement en attente"
              description="La file de validation est à jour. Les nouveaux événements soumis apparaîtront ici."
            />
          </Card>
        ) : (
          <section aria-label="Événements à examiner" className="mt-8 space-y-4">
            {events.map((event) => {
              const ticket = event.ticketTypes[0];
              const totalCapacity = event.ticketTypes.reduce((sum, item) => sum + item.quantity, 0);
              return (
                <Card key={event.id} className="overflow-hidden">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 px-5 py-5 sm:px-7">
                    <div className="min-w-0">
                      <Badge tone="warning">En attente de validation</Badge>
                      <h2 className="mt-3 text-xl font-black tracking-tight text-[#111326] sm:text-2xl">{event.title}</h2>
                      <p className="mt-1 text-sm text-slate-500">{event.city}, {event.countryCode} · {event.venue}</p>
                    </div>
                    <Badge tone="neutral">{event.ticketTypes.length} tarif{event.ticketTypes.length > 1 ? "s" : ""}</Badge>
                  </div>

                  <div className="grid gap-6 px-5 py-5 sm:px-7 lg:grid-cols-[minmax(0,1fr)_minmax(280px,.72fr)]">
                    <div className="min-w-0">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="rounded-xl bg-slate-50 p-4">
                          <p className="text-[10px] font-black uppercase tracking-[.15em] text-slate-400">Organisateur</p>
                          <p className="mt-2 text-sm font-bold text-[#111326]">{event.organizer.fullName}</p>
                          <p className="mt-1 break-all text-xs text-slate-500">{event.organizer.email}</p>
                        </div>
                        <div className="rounded-xl bg-slate-50 p-4">
                          <p className="text-[10px] font-black uppercase tracking-[.15em] text-slate-400">Date prévue</p>
                          <p className="mt-2 text-sm font-bold text-[#111326]">{new Date(event.startsAt).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Dakar" })}</p>
                        </div>
                      </div>

                      <div className="mt-5">
                        <p className="text-[10px] font-black uppercase tracking-[.15em] text-slate-400">Description</p>
                        <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-slate-600">{event.description}</p>
                      </div>

                      {ticket ? (
                        <div className="mt-5 flex flex-wrap gap-3">
                          <div className="rounded-xl border border-slate-200 px-4 py-3">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Premier tarif</p>
                            <p className="mt-1 text-sm font-black text-[#111326]">{ticket.name} · {ticket.price.toLocaleString("fr-FR")} FCFA</p>
                          </div>
                          <div className="rounded-xl border border-slate-200 px-4 py-3">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Capacité déclarée</p>
                            <p className="mt-1 text-sm font-black text-[#111326]">{totalCapacity.toLocaleString("fr-FR")} billets</p>
                          </div>
                        </div>
                      ) : null}
                    </div>

                    <div className="rounded-2xl bg-[#fafaff] p-4 sm:p-5">
                      <p className="text-sm font-black text-[#111326]">Décision de modération</p>
                      <p className="mt-1 text-xs leading-5 text-slate-500">Un motif est obligatoire pour refuser un événement. Chaque décision est vérifiée côté serveur et journalisée.</p>
                      <label className="mt-5 block text-xs font-bold text-slate-600">
                        Motif du refus
                        <Textarea
                          value={reasons[event.id] || ""}
                          onChange={(e) => setReasons((previous) => ({ ...previous, [event.id]: e.target.value }))}
                          placeholder="Expliquez les éléments à corriger…"
                          rows={3}
                          className="mt-2 bg-white"
                        />
                      </label>
                      <div className="mt-4 grid gap-2">
                        <Button type="button" disabled={busyId === event.id} onClick={() => reviewEvent(event.id, "APPROVE")} className="w-full">
                          {busyId === event.id ? "Traitement…" : "Approuver et publier"} <ArrowUpRight size={15} aria-hidden="true" />
                        </Button>
                        <Button type="button" variant="danger" disabled={busyId === event.id} onClick={() => reviewEvent(event.id, "REJECT")} className="w-full">
                          Refuser l’événement
                        </Button>
                      </div>
                    </div>
                  </div>
                </Card>
              );
            })}
          </section>
        )}

        <div className="mt-8 flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs leading-5 text-slate-500">
          <ShieldCheckIcon />
          <p>Les décisions de validation et de refus sont contrôlées côté serveur et consignées dans l’audit administratif.</p>
        </div>
      </div>
    </main>
  );
}

function ShieldCheckIcon() {
  return <span className="mt-0.5 shrink-0 text-violet-700" aria-hidden="true">◆</span>;
}
