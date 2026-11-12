"use client";

import { useEffect, useState } from "react";

type EventOption = { id: string; title: string; status: string; startsAt: string };
type Agent = { id: string; createdAt: string; user: { id: string; email: string; fullName: string; role: string } };

export function EventAgentManager({ events }: { events: EventOption[] }) {
  const [eventId, setEventId] = useState(events[0]?.id ?? "");
  const [email, setEmail] = useState("");
  const [agents, setAgents] = useState<Agent[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function loadAgents(targetEventId: string) {
    if (!targetEventId) return;
    const response = await fetch(`/api/organizer/events/${encodeURIComponent(targetEventId)}/agents`, { cache: "no-store" });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Liste des agents inaccessible.");
    setAgents(payload.agents as Agent[]);
  }

  useEffect(() => {
    void loadAgents(eventId).catch((cause) => setError(cause instanceof Error ? cause.message : "Chargement impossible."));
  }, [eventId]);

  async function assign(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!eventId || !email.trim() || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/organizer/events/${encodeURIComponent(eventId)}/agents`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Attribution impossible.");
      setEmail("");
      setNotice("Agent attribué. L’événement apparaîtra dans son espace de contrôle.");
      await loadAgents(eventId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Attribution impossible.");
    } finally { setBusy(false); }
  }

  async function revoke(agent: Agent) {
    if (!window.confirm(`Retirer ${agent.user.fullName} de cet événement et révoquer ses appareils ? Les contrôles hors ligne non synchronisés pourraient ne pas être validés.`)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/organizer/events/${encodeURIComponent(eventId)}/agents`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: agent.user.id }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Révocation impossible.");
      setNotice("Accès à l’événement et appareils de ce contrôleur révoqués.");
      await loadAgents(eventId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Révocation impossible.");
    } finally { setBusy(false); }
  }

  const selectedEvent = events.find((event) => event.id === eventId);
  return (
    <section className="mt-8 space-y-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <div>
        <label htmlFor="agent-event" className="block text-sm font-bold">Événement</label>
        <select id="agent-event" value={eventId} onChange={(event) => setEventId(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3">
          {events.map((event) => <option key={event.id} value={event.id}>{event.title} · {event.status}</option>)}
        </select>
      </div>

      <form onSubmit={assign} className="rounded-2xl bg-violet-50 p-5">
        <label htmlFor="agent-email" className="block text-sm font-bold">E-mail du compte contrôleur</label>
        <input id="agent-email" type="email" maxLength={254} required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="controleur@example.com" className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3" />
        <p className="mt-2 text-xs leading-5 text-slate-600">Le compte doit exister et son rôle SCANNER doit avoir été attribué par un administrateur. Aucun e-mail d’invitation n’est envoyé.</p>
        <button type="submit" disabled={busy || !eventId} className="mt-4 rounded-xl bg-violet-800 px-5 py-3 font-black text-white disabled:opacity-50">{busy ? "Enregistrement…" : "Assigner l’agent"}</button>
      </form>

      {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-800">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-900">{notice}</p>}

      <div>
        <h2 className="text-xl font-black">Agents assignés · {selectedEvent?.title}</h2>
        {agents.length ? <ul className="mt-4 divide-y divide-slate-100">
          {agents.map((agent) => <li key={agent.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
            <div><p className="font-bold">{agent.user.fullName}</p><p className="text-sm text-slate-600">{agent.user.email} · SCANNER</p></div>
            <button type="button" disabled={busy} onClick={() => void revoke(agent)} className="rounded-lg border border-red-200 px-3 py-2 text-sm font-bold text-red-700 disabled:opacity-50">Révoquer</button>
          </li>)}
        </ul> : <p className="mt-3 text-sm text-slate-600">Aucun agent attribué pour le moment.</p>}
      </div>
    </section>
  );
}
