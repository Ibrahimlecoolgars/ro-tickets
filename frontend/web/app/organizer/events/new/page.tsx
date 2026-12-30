
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { EventDateTimePicker } from "./event-date-time-picker";
import { ModernSelect } from "@/components/ui/modern-select";
import { parseLocalDateTime, validateTicketSalesWindows } from "@/lib/events/schedule-validation.mjs";

type EventForm = {
  title: string;
  city: string;
  venue: string;
  country: string;
  date: string;
  description: string;
};

type TicketTier = { name: string; price: string; quantity: string; salesStart: string; salesEnd: string };

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

const ALLOWED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
];

export default function NewEventPage() {
  const [form, setForm] = useState<EventForm>({
    title: "",
    city: "Dakar",
    venue: "",
    country: "Sénégal",
    date: "",
    description: "",
  });

  const [coverImage, setCoverImage] = useState<File | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!coverImage) {
      setCoverPreviewUrl(null);
      return;
    }

    const previewUrl = URL.createObjectURL(coverImage);
    setCoverPreviewUrl(previewUrl);

    return () => URL.revokeObjectURL(previewUrl);
  }, [coverImage]);
  const [ticketTiers, setTicketTiers] = useState<TicketTier[]>([
    { name: "Billet standard", price: "5000", quantity: "100", salesStart: "", salesEnd: "" },
  ]);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  function update(field: keyof EventForm, value: string) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  function handleImageChange(
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0] ?? null;
    setError("");

    if (!file) {
      setCoverImage(null);
      return;
    }

    const extension = file.name.split(".").pop()?.toLowerCase();
    const allowedExtensions = ["jpg", "jpeg", "png", "webp"];
    const hasAllowedType = ALLOWED_IMAGE_TYPES.includes(file.type);
    const hasAllowedExtension = Boolean(extension && allowedExtensions.includes(extension));

    if (!hasAllowedType && !hasAllowedExtension) {
      setError("Choisis une image JPG, PNG ou WebP.");
      e.target.value = "";
      setCoverImage(null);
      return;
    }

    if (file.size > MAX_IMAGE_SIZE) {
      setError("L'affiche ne doit pas dépasser 5 Mo.");
      e.target.value = "";
      setCoverImage(null);
      return;
    }

    setCoverImage(file);
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");

    const eventDate = parseLocalDateTime(form.date);

    if (
      !form.title.trim() ||
      !form.city.trim() ||
      !form.venue.trim() ||
      !eventDate ||
      !form.description.trim()
    ) {
      setError("Complète tous les champs obligatoires.");
      return;
    }

    const normalizedTiers = ticketTiers.map((tier) => ({
      name: tier.name.trim(),
      price: Number(tier.price),
      quantity: Number(tier.quantity),
      salesStart: tier.salesStart || null,
      salesEnd: tier.salesEnd || null,
    }));
    if (normalizedTiers.some((tier) =>
      !tier.name || tier.name.length > 80 ||
      !Number.isSafeInteger(tier.price) || tier.price < 0 ||
      !Number.isSafeInteger(tier.quantity) || tier.quantity < 1 ||
      (tier.salesStart && !parseLocalDateTime(tier.salesStart)) ||
      (tier.salesEnd && !parseLocalDateTime(tier.salesEnd)) ||
      (tier.salesStart && tier.salesEnd && new Date(tier.salesStart) >= new Date(tier.salesEnd))
    )) {
      setError("Vérifie le nom, le prix, la quantité et la période de vente de chaque tarif.");
      return;
    }

    const scheduleValidation = validateTicketSalesWindows(
      eventDate,
      normalizedTiers.map((tier) => ({
        salesStart: tier.salesStart ? parseLocalDateTime(tier.salesStart) : null,
        salesEnd: tier.salesEnd ? parseLocalDateTime(tier.salesEnd) : null,
      }))
    );
    if (!scheduleValidation.valid) {
      setError(scheduleValidation.error);
      return;
    }

    setLoading(true);

    try {
      const data = new FormData();

      data.append("title", form.title.trim());
      data.append("city", form.city.trim());
      data.append("venue", form.venue.trim());
      data.append("country", form.country);
      data.append("date", form.date);
      data.append("price", String(normalizedTiers[0].price));
      data.append("quantity", String(normalizedTiers[0].quantity));
      data.append("ticketTypes", JSON.stringify(normalizedTiers));
      data.append("description", form.description.trim());

      if (coverImage) {
        data.append("coverImage", coverImage);
      }

      const response = await fetch("/api/events", {
        method: "POST",
        body: data,
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || "Impossible d'enregistrer l'événement."
        );
      }

      setSent(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Une erreur est survenue. Réessaie."
      );
    } finally {
      setLoading(false);
    }
  }

  const input = "mt-2 block w-full min-w-0 rounded-xl border border-slate-200 bg-white px-4 py-3.5 text-[15px] text-slate-900 shadow-[0_1px_2px_rgba(16,17,38,0.03)] outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-violet-500 focus:ring-4 focus:ring-violet-500/10";
  const label = "block text-[13px] font-semibold tracking-[.01em] text-slate-700";

  const sections = [
    { label: "Informations", complete: Boolean(form.title.trim() && form.city.trim() && form.venue.trim() && form.date) },
    { label: "Tarifs", complete: ticketTiers.length > 0 && ticketTiers.every((tier) => tier.name.trim() && tier.price !== "" && Number.isSafeInteger(Number(tier.price)) && Number(tier.price) >= 0 && tier.quantity !== "" && Number.isSafeInteger(Number(tier.quantity)) && Number(tier.quantity) > 0) },
    { label: "Description", complete: Boolean(form.description.trim()) },
  ];
  const completedSections = sections.filter((section) => section.complete).length;
  const completionPercent = Math.round((completedSections / sections.length) * 100);
  const potentialRevenue = ticketTiers.reduce((sum, tier) => {
    const price = Number(tier.price);
    const quantity = Number(tier.quantity);
    return Number.isSafeInteger(price) && price >= 0 && Number.isSafeInteger(quantity) && quantity > 0 ? sum + price * quantity : sum;
  }, 0);
  const formatFcfa = (amount: number) => `${amount.toLocaleString("fr-FR")} F CFA`;

  if (sent) {
    return (
      <main className="min-h-screen bg-[#f5f5fa] px-4 py-10 sm:px-6">
        <div className="mx-auto max-w-xl rounded-[28px] border border-slate-200/80 bg-white p-7 shadow-[0_20px_60px_rgba(20,20,50,0.07)] sm:p-10">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-2xl text-emerald-700">✓</div>
          <p className="mt-6 text-xs font-bold uppercase tracking-[.18em] text-violet-700">RO TICKETS · ORGANISATEUR</p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-[#111326]">Événement soumis</h1>
          <p className="mt-3 leading-7 text-slate-600">Ton événement a bien été enregistré et placé en attente de validation. Il n'est pas encore visible par les acheteurs.</p>
          <div className="mt-6 flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-sm text-amber-950"><span className="h-2.5 w-2.5 rounded-full bg-amber-500" />Statut : <strong>En attente de validation</strong></div>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link className="rounded-xl bg-[#17152b] px-5 py-3 text-sm font-bold text-white transition hover:bg-violet-800" href="/organizer">Retour au tableau de bord</Link>
            <Link className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-bold text-slate-700 transition hover:bg-slate-50" href="/admin/review">Voir la file de validation</Link>
          </div>
        </div>
      </main>
    );
  }
  return (
    <main className="min-h-screen bg-[#f5f5fa] px-4 pb-16 pt-7 sm:px-6 sm:pt-10">
      <div className="mx-auto max-w-6xl">
        <Link href="/organizer" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-500 transition hover:text-violet-700">
          <span aria-hidden="true">←</span> Tableau de bord
        </Link>

        <div className="mt-7 grid gap-8 lg:grid-cols-[minmax(0,1fr)_310px] lg:items-start">
          <div className="min-w-0">
            <div className="mb-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-violet-100 bg-white px-3 py-1.5 text-[11px] font-bold uppercase tracking-[.14em] text-violet-700 shadow-sm">
                <span className="h-1.5 w-1.5 rounded-full bg-[#ff713d]" /> Espace organisateur
              </div>
              <h1 className="mt-4 text-3xl font-black tracking-[-.04em] text-[#111326] sm:text-4xl">Créer un événement<span className="text-[#ff713d]">.</span></h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500 sm:text-base">Renseigne les informations de ton événement. Il sera envoyé à notre équipe pour validation avant sa mise en ligne.</p>
              <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-label={`Formulaire complété à ${completionPercent} pour cent`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm font-bold text-[#111326]">Préparation de ton événement</p>
                  <p className="text-xs font-bold tabular-nums text-violet-700">{completedSections}/3 étapes · {completionPercent}%</p>
                </div>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-violet-600 transition-all duration-300" style={{ width: `${completionPercent}%` }} />
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2">
                  {sections.map((section, index) => (
                    <div key={section.label} className="flex min-w-0 items-center gap-2 text-[11px] font-semibold">
                      <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${section.complete ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{section.complete ? "✓" : String(index + 1).padStart(2, "0")}</span>
                      <span className={section.complete ? "truncate text-emerald-700" : "truncate text-slate-500"}>{section.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <form onSubmit={submit} className="space-y-5">
              <section className="rounded-[24px] border border-slate-200/80 bg-white p-5 shadow-[0_8px_30px_rgba(20,20,50,0.035)] sm:p-7">
                <div className="mb-6 flex items-start gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-xs font-black text-violet-700">01</span>
                  <div><h2 className="text-base font-bold tracking-tight text-[#111326]">Informations générales</h2><p className="mt-1 text-xs text-slate-500">Les détails essentiels pour présenter ton événement.</p></div>
                </div>
                <div className="space-y-5">
                  <label className={label}>Nom de l'événement *
                    <input className={input} value={form.title} onChange={(e) => update("title", e.target.value)} placeholder="Ex. Dakar Music Experience" required />
                  </label>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className={label}>Ville *
                      <input className={input} value={form.city} onChange={(e) => update("city", e.target.value)} required />
                    </label>
                    <label className={label}>Pays
                      <div className="mt-2"><ModernSelect value={form.country} onChange={(value) => update("country", value)} options={["Sénégal","Côte d’Ivoire","Guinée","Mali","Bénin","Togo","Nigeria","Ghana","Burkina Faso","Niger"].map((country) => ({ value: country, label: country }))} /></div>
                    </label>
                  </div>
                  <label className={label}>Lieu / adresse *
                    <input className={input} value={form.venue} onChange={(e) => update("venue", e.target.value)} placeholder="Salle, quartier ou adresse complète" required />
                  </label>
                  <div>
                    <span className={label}>Date et heure *</span>
                    <div className="mt-2">
                      <EventDateTimePicker value={form.date} onChange={(value) => update("date", value)} placeholder="Choisir la date de l'événement" />
                    </div>
                  </div>
                </div>
              </section>

              <section className="rounded-[24px] border border-slate-200/80 bg-white p-5 shadow-[0_8px_30px_rgba(20,20,50,0.035)] sm:p-7">
                <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-xs font-black text-violet-700">02</span>
                    <div><h2 className="text-base font-bold tracking-tight text-[#111326]">Tarifs et quotas</h2><p className="mt-1 text-xs text-slate-500">Configure les billets et leurs périodes de vente.</p></div>
                  </div>
                  <button type="button" disabled={ticketTiers.length >= 20} onClick={() => setTicketTiers((tiers) => [...tiers, { name: "", price: "", quantity: "", salesStart: "", salesEnd: "" }])} className="rounded-xl border border-violet-200 bg-violet-50/70 px-3.5 py-2.5 text-xs font-bold text-violet-800 transition hover:border-violet-300 hover:bg-violet-100 disabled:opacity-40">＋ Ajouter un tarif</button>
                </div>
                <div className="space-y-3">
                  {ticketTiers.map((tier, index) => (
                    <fieldset key={index} className="min-w-0 rounded-2xl border border-slate-200 bg-[#fafafe] p-4 sm:p-5">
                      <div className="flex items-center justify-between gap-3">
                        <legend className="text-sm font-bold text-slate-800">Tarif {String(index + 1).padStart(2, "0")}</legend>
                        {ticketTiers.length > 1 && <button type="button" onClick={() => setTicketTiers((tiers) => tiers.filter((_, i) => i !== index))} className="rounded-lg px-2 py-1 text-xs font-semibold text-rose-600 transition hover:bg-rose-50">Supprimer</button>}
                      </div>
                      <div className="mt-4 grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        <label className={label}>Nom du tarif
                          <input className={input} maxLength={80} value={tier.name} onChange={(e) => setTicketTiers((tiers) => tiers.map((item, i) => i === index ? { ...item, name: e.target.value } : item))} required />
                        </label>
                        <label className={label}>Prix (FCFA)
                          <input type="number" min="0" step="1" className={input+" [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"} value={tier.price} onChange={(e) => setTicketTiers((tiers) => tiers.map((item, i) => i === index ? { ...item, price: e.target.value } : item))} required />
                        </label>
                        <label className={label}>Quantité disponible
                          <input type="number" min="1" step="1" className={input+" [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"} value={tier.quantity} onChange={(e) => setTicketTiers((tiers) => tiers.map((item, i) => i === index ? { ...item, quantity: e.target.value } : item))} required />
                        </label>
                      </div>
                      <div className="mt-4 grid min-w-0 gap-4 sm:grid-cols-2">
                        <div>
                          <p className={label}>Début des ventes <span className="font-normal text-slate-400">(facultatif)</span></p>
                          <div className="mt-2"><EventDateTimePicker optional value={tier.salesStart} onChange={(value) => setTicketTiers((tiers) => tiers.map((item, i) => i === index ? { ...item, salesStart: value } : item))} placeholder="Date d'ouverture" /></div>
                        </div>
                        <div>
                          <p className={label}>Fin des ventes <span className="font-normal text-slate-400">(facultatif)</span></p>
                          <div className="mt-2"><EventDateTimePicker optional value={tier.salesEnd} onChange={(value) => setTicketTiers((tiers) => tiers.map((item, i) => i === index ? { ...item, salesEnd: value } : item))} placeholder="Date de clôture" /></div>
                        </div>
                      </div>
                    </fieldset>
                  ))}
                </div>
              </section>

              <section className="rounded-[24px] border border-slate-200/80 bg-white p-5 shadow-[0_8px_30px_rgba(20,20,50,0.035)] sm:p-7">
                <div className="mb-6 flex items-start gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-xs font-black text-violet-700">03</span>
                  <div><h2 className="text-base font-bold tracking-tight text-[#111326]">Visuels et description</h2><p className="mt-1 text-xs text-slate-500">Ajoute une affiche et donne envie de participer.</p></div>
                </div>
                <div className="space-y-5">
                  <div>
                    <label className={label}>Affiche de l'événement
                      <span className="mt-2 flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-4 transition hover:border-violet-300 hover:bg-violet-50/40">
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-violet-700 shadow-sm">↑</span>
                        <span className="min-w-0 flex-1 text-sm font-semibold text-slate-700">{coverImage?.name || "Aucune affiche sélectionnée"}</span>
                        <span className="relative inline-flex cursor-pointer items-center rounded-lg bg-[#17152b] px-4 py-2.5 text-xs font-bold text-white hover:bg-violet-800">
                          {coverImage ? "Changer l'affiche" : "Choisir une affiche"}
                          <input type="file" accept="image/jpeg,image/png,image/webp" className="absolute inset-0 h-full w-full cursor-pointer opacity-0" onChange={handleImageChange} aria-label="Choisir une affiche" />
                        </span>
                      </span>
                    </label>
                    <p className="mt-2 text-xs text-slate-400">JPG, PNG ou WebP · 5 Mo maximum · Facultatif</p>
                    {coverImage && <p className="mt-2 flex items-center gap-2 text-xs font-semibold text-emerald-700"><span>✓</span> {coverImage.name}</p>}
                  </div>
                  <label className={label}>Description *
                    <textarea rows={5} className={input + " resize-y"} value={form.description} onChange={(e) => update("description", e.target.value)} placeholder="Présente l'événement, le programme et les informations utiles." required />
                  </label>
                </div>
              </section>

              {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-semibold text-rose-700">{error}</p>}
              <div className="flex flex-col gap-3 rounded-[24px] border border-slate-200/80 bg-white p-5 shadow-[0_8px_30px_rgba(20,20,50,0.035)] sm:flex-row sm:items-center sm:justify-between sm:p-6">
                <p className="max-w-lg text-xs leading-5 text-slate-500">Après soumission, ton événement sera vérifié par l'équipe RO TICKETS avant sa publication.</p>
                <button type="submit" disabled={loading} className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-[#17152b] px-6 py-3 text-sm font-bold text-white shadow-lg shadow-violet-950/10 transition hover:-translate-y-0.5 hover:bg-violet-800 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto">
                  {loading ? "Enregistrement en cours…" : "Soumettre pour validation"}
                </button>
              </div>
            </form>
          </div>

          <aside className="hidden lg:block">
            <div className="sticky top-28 z-0 overflow-hidden rounded-[24px] border border-[#28243e] bg-[#17152b] p-6 text-white shadow-[0_18px_50px_rgba(23,21,43,0.18)]">
              <div className="flex items-center justify-between"><span className="text-[10px] font-bold uppercase tracking-[.18em] text-violet-200">Aperçu en direct</span><span className="rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-semibold text-white/70">Brouillon</span></div>
              <div className="mt-8 flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-black/20 p-2 text-xs text-white/40">
                {coverPreviewUrl ? (
                  <img
                    src={coverPreviewUrl}
                    alt={`Affiche de ${form.title.trim() || "ton événement"}`}
                    className="h-full w-full object-contain"
                    onError={() => setError("Impossible de lire cette image. Essaie un fichier JPG, PNG ou WebP standard.")}
                  />
                ) : (
                  coverImage ? "Chargement de l’affiche…" : "Ton affiche apparaîtra ici"
                )}
              </div>
              <h2 className="mt-5 break-words text-xl font-black tracking-tight">{form.title.trim() || "Nom de ton événement"}</h2>
              <p className="mt-2 text-sm text-white/60">{form.city || "Ville"}{form.country ? " · " + form.country : ""}</p>
              <p className="mt-1 text-xs text-white/40">{form.venue || "Lieu de l'événement"}</p>
              <div className="my-6 h-px bg-white/10" />
              <div className="flex items-end justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-widest text-white/40">À partir de</p><p className="mt-1 text-2xl font-black">{ticketTiers[0]?.price ? Number(ticketTiers[0].price).toLocaleString("fr-FR") + " F" : "—"}</p></div><p className="text-right text-xs text-white/50">{ticketTiers.reduce((sum, tier) => sum + (Number(tier.quantity) || 0), 0).toLocaleString("fr-FR")} billets</p></div>
              <div className="mt-5 rounded-2xl border border-white/10 bg-white/[.05] p-4">
                <p className="text-[10px] font-bold uppercase tracking-widest text-white/40">Potentiel brut si tous les billets sont vendus</p>
                <p className="mt-2 text-xl font-black text-[#d9f36a]">{formatFcfa(potentialRevenue)}</p>
                <p className="mt-1 text-[10px] leading-4 text-white/40">Estimation indicative, avant frais et commissions. Ce n'est pas un chiffre d'affaires encaissé.</p>
              </div>
              <p className="mt-5 text-[11px] leading-5 text-white/40">L'aperçu se met à jour pendant que tu complètes le formulaire.</p>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}
