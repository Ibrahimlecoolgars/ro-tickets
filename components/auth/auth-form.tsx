"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { authClient } from "@/lib/auth-client";

type AuthFormProps = {
  mode: "login" | "register";
  callbackURL?: string;
};

export function AuthForm({ mode, callbackURL = "/organizer" }: AuthFormProps) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const isRegister = mode === "register";

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);

    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") ?? "").trim().toLowerCase();
    const password = String(formData.get("password") ?? "");

    try {
      const result = isRegister
        ? await authClient.signUp.email({
            name: String(formData.get("fullName") ?? "").trim(),
            email,
            password,
            callbackURL,
          })
        : await authClient.signIn.email({ email, password, callbackURL });

      if (result.error) {
        setError(
          isRegister
            ? "Création du compte impossible. Vérifie les champs ou connecte-toi si tu as déjà un compte."
            : "Adresse e-mail ou mot de passe incorrect."
        );
        return;
      }

      router.replace(callbackURL);
      router.refresh();
    } catch {
      setError("Le service de connexion est temporairement indisponible.");
    } finally {
      setLoading(false);
    }
  }

  const inputClass =
    "mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-100";

  return (
    <main className="grid min-h-screen place-items-center bg-[#f7f7fb] px-5 py-12">
      <section className="w-full max-w-md rounded-3xl border border-slate-100 bg-white p-7 shadow-xl shadow-slate-900/5 sm:p-9">
        <Link href="/" className="text-xl font-black tracking-tight">
          <span className="text-violet-600">RO</span> TICKETS
          <span className="text-orange-500">.</span>
        </Link>

        <p className="mt-8 text-xs font-black uppercase tracking-[.2em] text-violet-600">
          Espace organisateur
        </p>
        <h1 className="mt-2 text-3xl font-black">
          {isRegister ? "Créer un compte" : "Bienvenue"}
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-500">
          {isRegister
            ? "Crée ton compte pour préparer et gérer tes événements."
            : "Connecte-toi pour accéder à ton espace RO TICKETS."}
        </p>

        {error && (
          <p
            role="alert"
            className="mt-5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            {error}
          </p>
        )}

        <form onSubmit={submit} className="mt-7 space-y-5">
          {isRegister && (
            <label className="block text-sm font-semibold text-slate-700">
              Nom complet
              <input
                className={inputClass}
                name="fullName"
                autoComplete="name"
                minLength={2}
                maxLength={120}
                required
              />
            </label>
          )}

          <label className="block text-sm font-semibold text-slate-700">
            Adresse e-mail
            <input
              className={inputClass}
              name="email"
              type="email"
              autoComplete="email"
              maxLength={254}
              required
            />
          </label>

          <label className="block text-sm font-semibold text-slate-700">
            Mot de passe
            <input
              className={inputClass}
              name="password"
              type="password"
              autoComplete={isRegister ? "new-password" : "current-password"}
              minLength={isRegister ? 12 : 1}
              maxLength={128}
              required
            />
            {isRegister && (
              <span className="mt-1 block text-xs font-normal text-slate-500">
                12 caractères minimum.
              </span>
            )}
          </label>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-[#101126] px-5 py-3.5 font-bold text-white transition hover:bg-violet-700 disabled:cursor-wait disabled:opacity-60"
          >
            {loading
              ? "Patiente…"
              : isRegister
                ? "Créer mon compte"
                : "Se connecter"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-500">
          {isRegister ? "Tu as déjà un compte ?" : "Pas encore de compte ?"}{" "}
          <Link
            className="font-bold text-violet-700 hover:text-violet-900"
            href={isRegister ? "/login" : "/register"}
          >
            {isRegister ? "Se connecter" : "Créer un compte"}
          </Link>
        </p>
      </section>
    </main>
  );
}
