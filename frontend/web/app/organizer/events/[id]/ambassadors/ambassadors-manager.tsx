"use client";

import { useCallback, useEffect, useState } from "react";

type Metrics = { accrued: number; paid: number; orders: number };
type Ambassador = {
  id: string;
  name: string;
  email: string | null;
  phoneE164: string | null;
  referralCode: string;
  commissionRateBps: number;
  status: "ACTIVE" | "REVOKED";
  createdAt: string;
  revokedAt: string | null;
  metrics: Metrics;
  referralPath: string;
};
type Props = { eventId: string; eventSlug: string; currency: string };

function money(value: number, currency: string) {
  try { return new Intl.NumberFormat("fr-FR", { style: "currency", currency, maximumFractionDigits: 0 }).format(value); }
  catch { return `${new Intl.NumberFormat("fr-FR").format(value)} ${currency}`; }
}

export function AmbassadorsManager({ eventId, eventSlug, currency }: Props) {
  const [ambassadors, setAmbassadors] = useState<Ambassador[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phoneE164, setPhoneE164] = useState("");
  const [rate, setRate] = useState("10");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/organizer/events/${eventId}/ambassadors`, { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Chargement impossible.");
      setAmbassadors(payload.ambassadors ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Chargement impossible.");
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => { void load(); }, [load]);

  async function createAmbassador(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const commissionRateBps = Math.round(Number(rate) * 100);
      const response = await fetch(`/api/organizer/events/${eventId}/ambassadors`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, phoneE164, commissionRateBps }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Création impossible.");
      setName(""); setEmail(""); setPhoneE164("");
      setNotice("Ambassadeur créé. Son lien de recommandation est prêt.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Création impossible.");
    } finally {
      setSaving(false);
    }
  }

  async function revoke(ambassadorId: string) {
    if (!window.confirm("Révoquer cet ambassadeur ? Les commandes déjà attribuées garderont leur attribution.")) return;
    setError(""); setNotice("");
    try {
      const response = await fetch(`/api/organizer/events/${eventId}/ambassadors`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ambassadorId }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Révocation impossible.");
      setNotice("Ambassadeur révoqué. Son code ne peut plus attribuer de nouvelles commandes.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Révocation impossible.");
    }
  }

  async function copyLink(path: string) {
    const url = new URL(path, window.location.origin).toString();
    try {
      await navigator.clipboard.writeText(url);
      setNotice("Lien de recommandation copié.");
    } catch {
      setError("Impossible de copier automatiquement. Copie le lien affiché.");
    }
  }

  const activeCount = ambassadors.filter((item) => item.status === "ACTIVE").length;
  const accruedTotal = ambassadors.reduce((sum, item) => sum + item.metrics.accrued, 0);
  const paidTotal = ambassadors.reduce((sum, item) => sum + item.metrics.paid, 0);
  const inputClass = "mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-100";

  return (
    <div className="mt-6 space-y-6">
      <section className="grid gap-4 sm:grid-cols-3">
        {[
          { label: "Ambassadeurs actifs", value: activeCount.toLocaleString("fr-FR") },
          { label: "Commissions générées", value: money(accruedTotal, currency) },
          { label: "Commissions payées", value: money(paidTotal, currency) },
        ].map((item) => (
          <div key={item.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">{item.label}</p>
            <p className="mt-2 text-2xl font-black tabular-nums text-slate-950">{item.value}</p>
          </div>
        ))}
      </section>

      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div>
          <h2 className="text-lg font-black text-slate-950">Ajouter un ambassadeur</h2>
          <p className="mt-1 text-sm text-slate-500">Un code unique sera créé pour cet événement uniquement.</p>
        </div>
        <form onSubmit={createAmbassador} className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="text-xs font-bold text-slate-600">Nom complet *
            <input className={inputClass} required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex. Awa Diop" />
          </label>
          <label className="text-xs font-bold text-slate-600">E-mail
            <input className={inputClass} type="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="awa@example.com" />
          </label>
          <label className="text-xs font-bold text-slate-600">Téléphone au format international
            <input className={inputClass} type="tel" pattern="\+[1-9][0-9]{7,14}" value={phoneE164} onChange={(e) => setPhoneE164(e.target.value)} placeholder="+221771234567" />
          </label>
          <label className="text-xs font-bold text-slate-600">Commission (%)
            <input className={inputClass} type="number" min="0" max="100" step="0.01" required value={rate} onChange={(e) => setRate(e.target.value)} />
          </label>
          <div className="sm:col-span-2">
            <button disabled={saving} className="rounded-full bg-violet-700 px-6 py-3 text-sm font-black text-white transition hover:bg-violet-800 disabled:opacity-50">
              {saving ? "Création…" : "Créer l’ambassadeur"}
            </button>
          </div>
        </form>
      </section>

      {error && <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>}
      {notice && <p role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</p>}

      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-6 py-5">
          <h2 className="text-lg font-black text-slate-950">Réseau de recommandation</h2>
          <p className="mt-1 text-sm text-slate-500">Ventes payées attribuées et commissions enregistrées par commande.</p>
        </div>
        {loading ? <p className="p-8 text-sm text-slate-500">Chargement des ambassadeurs…</p>
          : ambassadors.length === 0 ? <p className="p-8 text-sm text-slate-500">Aucun ambassadeur pour cet événement.</p>
          : <div className="divide-y divide-slate-100">
            {ambassadors.map((item) => (
              <article key={item.id} className="p-6">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-black text-slate-950">{item.name}</h3>
                      <span className={item.status === "ACTIVE" ? "rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700" : "rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-500"}>
                        {item.status === "ACTIVE" ? "Actif" : "Révoqué"}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{[item.email, item.phoneE164].filter(Boolean).join(" · ") || "Aucune coordonnée"}</p>
                    <p className="mt-3 text-xs font-bold uppercase tracking-wide text-violet-700">{item.referralCode} · {(item.commissionRateBps / 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} %</p>
                  </div>
                  <div className="grid grid-cols-3 gap-3 text-right">
                    <div><p className="text-[10px] font-bold uppercase text-slate-400">Ventes</p><p className="mt-1 font-black text-slate-950">{item.metrics.orders}</p></div>
                    <div><p className="text-[10px] font-bold uppercase text-slate-400">Générées</p><p className="mt-1 font-black text-slate-950">{money(item.metrics.accrued, currency)}</p></div>
                    <div><p className="text-[10px] font-bold uppercase text-slate-400">Payées</p><p className="mt-1 font-black text-slate-950">{money(item.metrics.paid, currency)}</p></div>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <button type="button" onClick={() => void copyLink(item.referralPath)} className="rounded-full border border-violet-200 bg-violet-50 px-4 py-2 text-xs font-bold text-violet-800 hover:bg-violet-100">
                    Copier le lien
                  </button>
                  <span className="min-w-0 break-all text-xs text-slate-500">/events/{eventSlug}?ref={item.referralCode}</span>
                  {item.status === "ACTIVE" && <button type="button" onClick={() => void revoke(item.id)} className="ml-auto text-xs font-bold text-red-600 underline underline-offset-4">Révoquer</button>}
                </div>
              </article>
            ))}
          </div>}
      </section>
      <p className="text-xs leading-5 text-slate-500">Les commissions sont calculées sur le sous-total des billets et enregistrées après confirmation du paiement. Le paiement effectif des commissions n’est pas encore automatisé.</p>
    </div>
  );
}
