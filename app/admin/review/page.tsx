"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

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
      const response = await fetch("/api/admin/events");
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Impossible de charger les événements.");
      }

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

  async function reviewEvent(
    id: string,
    action: "APPROVE" | "REJECT"
  ) {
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
      const response = await fetch(`/api/admin/events/${id}/review`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action, reason }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Impossible de traiter cet événement.");
      }

      await loadEvents();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Une erreur est survenue.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <main className="min-h-screen bg-[#080b1b] px-6 py-10 text-white">
      <div className="mx-auto max-w-5xl">
        <Link
          href="/organizer"
          className="text-sm font-semibold text-cyan-300"
        >
          ← Espace organisateur
        </Link>

        <p className="mt-7 text-xs font-black tracking-[.2em] text-cyan-300">
          RO TICKETS · ADMINISTRATION
        </p>

        <h1 className="mt-2 text-3xl font-black sm:text-4xl">
          Validation des événements
        </h1>

        <p className="mt-2 text-slate-400">
          Vérifie les informations avant publication.
        </p>

        <div className="mt-7 grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
            <p className="text-sm text-slate-400">En attente</p>
            <p className="mt-2 text-3xl font-black">{stats.pending}</p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
            <p className="text-sm text-slate-400">Approuvés</p>
            <p className="mt-2 text-3xl font-black">{stats.approved}</p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
            <p className="text-sm text-slate-400">Refusés</p>
            <p className="mt-2 text-3xl font-black">{stats.rejected}</p>
          </div>
        </div>

        {error && (
          <p className="mt-5 rounded-xl bg-red-950 p-3 text-sm text-red-200">
            {error}
          </p>
        )}

        {!ready ? (
          <p className="mt-8 text-slate-400">Chargement...</p>
        ) : events.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-white/10 bg-white/5 p-8 text-center">
            <h2 className="text-xl font-bold">
              Aucun événement en attente
            </h2>
          </div>
        ) : (
          <div className="mt-8 space-y-5">
            {events.map((event) => {
              const ticket = event.ticketTypes[0];

              return (
                <article
                  key={event.id}
                  className="rounded-2xl border border-white/10 bg-white/5 p-6"
                >
                  <span className="rounded-full bg-amber-300/15 px-3 py-1 text-xs font-bold text-amber-200">
                    EN ATTENTE
                  </span>

                  <h2 className="mt-3 text-2xl font-black">
                    {event.title}
                  </h2>

                  <p className="mt-1 text-sm text-slate-400">
                    {event.city}, {event.countryCode} · {event.venue}
                  </p>

                  <p className="mt-3 text-sm text-slate-300">
                    Organisateur : {event.organizer.fullName}
                  </p>

                  <p className="text-sm text-slate-400">
                    {event.organizer.email}
                  </p>

                  <p className="mt-4 whitespace-pre-wrap leading-7 text-slate-300">
                    {event.description}
                  </p>

                  <p className="mt-3 text-sm text-slate-400">
                    Date : {new Date(event.startsAt).toLocaleString("fr-FR")}
                  </p>

                  {ticket && (
                    <div className="mt-4 text-sm">
                      <p className="font-bold">
                        {ticket.price.toLocaleString("fr-FR")} FCFA
                      </p>
                      <p className="text-slate-400">
                        {ticket.quantity} billets disponibles
                      </p>
                    </div>
                  )}

                  <div className="mt-6 border-t border-white/10 pt-5">
                    <label className="mb-2 block text-sm font-semibold text-slate-300">
                      Motif du refus (obligatoire pour refuser)
                    </label>

                    <textarea
                      value={reasons[event.id] || ""}
                      onChange={(e) =>
                        setReasons((previous) => ({
                          ...previous,
                          [event.id]: e.target.value,
                        }))
                      }
                      placeholder="Explique pourquoi cet événement est refusé..."
                      rows={3}
                      className="w-full rounded-xl border border-white/10 bg-[#080b1b] p-3 text-sm text-white outline-none focus:border-cyan-400"
                    />

                    <div className="mt-4 flex flex-wrap gap-3">
                      <button
                        type="button"
                        disabled={busyId === event.id}
                        onClick={() => reviewEvent(event.id, "APPROVE")}
                        className="rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-600 disabled:opacity-50"
                      >
                        {busyId === event.id
                          ? "Traitement..."
                          : "Approuver et publier"}
                      </button>

                      <button
                        type="button"
                        disabled={busyId === event.id}
                        onClick={() => reviewEvent(event.id, "REJECT")}
                        className="rounded-xl bg-red-600 px-5 py-3 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50"
                      >
                        Refuser
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <div className="mt-8 rounded-xl border border-amber-300/20 bg-amber-300/10 p-4 text-xs leading-5 text-amber-100">
          Version de développement : données lues depuis PostgreSQL.
          Les protections d'accès administrateur restent à implémenter.
        </div>
      </div>
    </main>
  );
}
