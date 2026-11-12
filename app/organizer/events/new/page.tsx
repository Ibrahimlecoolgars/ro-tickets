
"use client";

import { useState } from "react";
import Link from "next/link";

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

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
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

    if (
      !form.title.trim() ||
      !form.city.trim() ||
      !form.venue.trim() ||
      !form.date ||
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
      (tier.salesStart && Number.isNaN(new Date(tier.salesStart).getTime())) ||
      (tier.salesEnd && Number.isNaN(new Date(tier.salesEnd).getTime())) ||
      (tier.salesStart && tier.salesEnd && new Date(tier.salesStart) >= new Date(tier.salesEnd))
    )) {
      setError("Vérifie le nom, le prix, la quantité et la période de vente de chaque tarif.");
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

  const input =
    "mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-slate-900 outline-none focus:border-violet-500";

  const label = "block text-sm font-semibold text-slate-700";

  if (sent) {
    return (
      <main className="min-h-screen bg-[#f7f7fb] px-6 py-16">
        <div className="mx-auto max-w-2xl rounded-3xl border bg-white p-8 shadow-sm">
          <div className="text-sm font-black tracking-widest text-emerald-600">
            RO TICKETS · ORGANISATEUR
          </div>

          <h1 className="mt-3 text-3xl font-black">
            Événement soumis
          </h1>

          <p className="mt-4 leading-7 text-slate-600">
            Ton événement a bien été enregistré dans PostgreSQL et
            placé en attente de validation. Il n'est pas encore visible
            par les acheteurs.
          </p>

          <div className="mt-6 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">
            Statut : <strong>En attente de validation</strong>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              className="rounded-xl bg-[#101126] px-5 py-3 font-bold text-white"
              href="/organizer"
            >
              Retour au tableau de bord
            </Link>

            <Link
              className="rounded-xl border px-5 py-3 font-bold"
              href="/admin/review"
            >
              Voir la file de validation
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f7f7fb] px-6 py-10">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/organizer"
          className="text-sm font-semibold text-violet-700"
        >
          ← Tableau de bord
        </Link>

        <div className="mt-6 rounded-3xl border border-slate-100 bg-white p-7 shadow-sm sm:p-9">
          <p className="text-xs font-black tracking-[.2em] text-violet-600">
            ESPACE ORGANISATEUR
          </p>

          <h1 className="mt-2 text-3xl font-black">
            Créer un événement
          </h1>

          <p className="mt-2 text-slate-500">
            Prépare ton événement. Il sera soumis à validation avant
            toute publication.
          </p>

          <form onSubmit={submit} className="mt-8 space-y-5">
            <div>
              <label className={label}>
                Nom de l'événement *
              </label>
              <input
                className={input}
                value={form.title}
                onChange={(e) => update("title", e.target.value)}
                placeholder="Ex. Dakar Music Experience"
                required
              />
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label className={label}>Ville *</label>
                <input
                  className={input}
                  value={form.city}
                  onChange={(e) => update("city", e.target.value)}
                  required
                />
              </div>

              <div>
                <label className={label}>Pays</label>
                <select
                  className={input}
                  value={form.country}
                  onChange={(e) => update("country", e.target.value)}
                >
                  <option>Sénégal</option>
                  <option>Côte d’Ivoire</option>
                  <option>Guinée</option>
                  <option>Mali</option>
                  <option>Bénin</option>
                  <option>Togo</option>
                  <option>Nigeria</option>
                  <option>Ghana</option>
                  <option>Burkina Faso</option>
                  <option>Niger</option>
                </select>
              </div>
            </div>

            <div>
              <label className={label}>Lieu / adresse *</label>
              <input
                className={input}
                value={form.venue}
                onChange={(e) => update("venue", e.target.value)}
                placeholder="Nom de la salle, quartier, adresse"
                required
              />
            </div>

            <div>
              <label className={label}>Date et heure *</label>
              <input
                type="datetime-local"
                className={input}
                value={form.date}
                onChange={(e) => update("date", e.target.value)}
                required
              />
            </div>

            <section className="rounded-2xl border border-slate-200 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-bold">Tarifs et quotas</h2>
                  <p className="mt-1 text-xs text-slate-500">Chaque tarif peut avoir sa propre période de vente.</p>
                </div>
                <button
                  type="button"
                  disabled={ticketTiers.length >= 20}
                  onClick={() => setTicketTiers((tiers) => [...tiers, { name: "", price: "", quantity: "", salesStart: "", salesEnd: "" }])}
                  className="rounded-full border border-violet-200 px-4 py-2 text-sm font-bold text-violet-700 disabled:opacity-40"
                >
                  + Ajouter un tarif
                </button>
              </div>
              <div className="mt-4 space-y-4">
                {ticketTiers.map((tier, index) => (
                  <fieldset key={index} className="rounded-xl bg-slate-50 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <legend className="font-bold">Tarif {index + 1}</legend>
                      {ticketTiers.length > 1 && <button type="button" onClick={() => setTicketTiers((tiers) => tiers.filter((_, i) => i !== index))} className="text-xs font-semibold text-red-700">Supprimer</button>}
                    </div>
                    <div className="mt-2 grid gap-3 sm:grid-cols-3">
                      <label className={label}>Nom
                        <input className={input} maxLength={80} value={tier.name} onChange={(e) => setTicketTiers((tiers) => tiers.map((item, i) => i === index ? { ...item, name: e.target.value } : item))} required />
                      </label>
                      <label className={label}>Prix (FCFA)
                        <input type="number" min="0" step="1" className={input} value={tier.price} onChange={(e) => setTicketTiers((tiers) => tiers.map((item, i) => i === index ? { ...item, price: e.target.value } : item))} required />
                      </label>
                      <label className={label}>Quantité
                        <input type="number" min="1" step="1" className={input} value={tier.quantity} onChange={(e) => setTicketTiers((tiers) => tiers.map((item, i) => i === index ? { ...item, quantity: e.target.value } : item))} required />
                      </label>
                    </div>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <label className={label}>Ouverture des ventes (facultatif)
                        <input type="datetime-local" className={input} value={tier.salesStart} onChange={(e) => setTicketTiers((tiers) => tiers.map((item, i) => i === index ? { ...item, salesStart: e.target.value } : item))} />
                      </label>
                      <label className={label}>Clôture des ventes (facultatif)
                        <input type="datetime-local" className={input} value={tier.salesEnd} onChange={(e) => setTicketTiers((tiers) => tiers.map((item, i) => i === index ? { ...item, salesEnd: e.target.value } : item))} />
                      </label>
                    </div>
                  </fieldset>
                ))}
              </div>
            </section>

            <div>
              <label className={label}>Affiche de l'événement</label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className={input}
                onChange={handleImageChange}
              />
              <p className="mt-2 text-xs text-slate-500">
                JPG, PNG ou WebP · 5 Mo maximum · Facultatif
              </p>

              {coverImage && (
                <p className="mt-2 text-sm font-semibold text-emerald-700">
                  Affiche sélectionnée : {coverImage.name}
                </p>
              )}
            </div>

            <div>
              <label className={label}>Description *</label>
              <textarea
                rows={5}
                className={input}
                value={form.description}
                onChange={(e) => update("description", e.target.value)}
                placeholder="Présente l'événement, le programme et les informations utiles."
                required
              />
            </div>

            {error && (
              <p className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">
                {error}
              </p>
            )}

            <div className="rounded-2xl bg-amber-50 p-4 text-sm leading-6 text-amber-900">
              La soumission enregistre l'événement et son affiche
              dans le système. Un administrateur doit ensuite le
              vérifier et l'approuver.
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#101126] px-5 py-4 font-bold text-white hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading
                ? "Enregistrement en cours..."
                : "Soumettre pour validation"}
            </button>
          </form>
        </div>

        <p className="mt-4 text-xs leading-5 text-slate-500">
          Version de développement : stockage local des affiches et
          enregistrement via PostgreSQL. L'authentification et les
          protections administratives restent à implémenter.
        </p>
      </div>
    </main>
  );
}

