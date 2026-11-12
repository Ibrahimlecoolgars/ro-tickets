"use client";

import { useEffect, useState } from "react";

type FeeSetting = {
  id: string;
  currency: string;
  amountPerTicket: number;
  active: boolean;
};

export function FeeSettingsManager() {
  const [settings, setSettings] = useState<FeeSetting[]>([]);
  const [currency, setCurrency] = useState("XOF");
  const [amount, setAmount] = useState("0");
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function load() {
    setError("");
    try {
      const response = await fetch("/api/admin/fees", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Chargement impossible.");
      setSettings(data.settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur de chargement.");
    }
  }

  useEffect(() => { void load(); }, []);

  function selectSetting(setting: FeeSetting) {
    setCurrency(setting.currency);
    setAmount(String(setting.amountPerTicket));
    setActive(setting.active);
    setMessage("");
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/fees", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currency,
          amountPerTicket: Number(amount),
          active,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Enregistrement impossible.");
      setMessage("Paramètres enregistrés. Ils s'appliquent uniquement aux nouvelles ventes payées.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur d'enregistrement.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-8 space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-black">Tarifs configurés</h2>
        {settings.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">Aucun tarif configuré. Aucune commission ne sera prélevée tant qu'un tarif actif n'est pas enregistré.</p>
        ) : (
          <div className="mt-4 divide-y divide-slate-100">
            {settings.map((setting) => (
              <button key={setting.id} type="button" onClick={() => selectSetting(setting)}
                className="flex w-full items-center justify-between gap-4 py-3 text-left hover:bg-slate-50">
                <span>
                  <span className="block font-bold">{setting.currency}</span>
                  <span className="text-xs text-slate-500">{setting.active ? "Actif" : "Désactivé"}</span>
                </span>
                <span className="font-black">{setting.amountPerTicket.toLocaleString("fr-FR")} {setting.currency} / billet</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <form onSubmit={save} className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-black">Créer ou modifier un tarif</h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-semibold">
            Devise (code ISO)
            <input value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())}
              maxLength={3} pattern="[A-Z]{3}" required
              className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3" />
          </label>
          <label className="text-sm font-semibold">
            Commission fixe par billet
            <input inputMode="numeric" pattern="[0-9]*" min="0" max="1000000" step="1" value={amount}
              onChange={(e) => setAmount(e.target.value)} required
              className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" />
          </label>
        </div>
        <label className="mt-5 flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-slate-200 p-4 text-sm font-semibold">
          <span>Activer ce tarif pour les nouvelles ventes payées</span>
          <span className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full bg-slate-300 transition has-[:checked]:bg-violet-700">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="peer sr-only" />
            <span className="pointer-events-none absolute left-1 h-4 w-4 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
          </span>
        </label>
        {error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {message && <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">{message}</p>}
        <button disabled={busy} className="mt-6 rounded-xl bg-slate-950 px-5 py-3 font-bold text-white disabled:opacity-50">
          {busy ? "Enregistrement..." : "Enregistrer le tarif"}
        </button>
      </form>
    </section>
  );
}
