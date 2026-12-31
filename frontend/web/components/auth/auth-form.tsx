"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowUpRight, CalendarDays, BarChart3, ShieldCheck, Ticket } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Alert, Badge, Button, Input } from "@/components/ui/ro-ui";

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

  return (
    <main className="rt-page relative isolate grid min-h-screen place-items-center overflow-hidden px-4 py-8 sm:px-6 sm:py-12">
      <div aria-hidden="true" className="pointer-events-none absolute -right-40 -top-40 -z-10 h-[34rem] w-[34rem] rounded-full bg-violet-200/50 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-48 -left-32 -z-10 h-[30rem] w-[30rem] rounded-full bg-orange-100/70 blur-3xl" />

      <div className="grid w-full max-w-5xl overflow-hidden rounded-[2rem] border border-slate-200/80 bg-white shadow-[0_30px_90px_rgba(17,19,38,.10)] lg:grid-cols-[.92fr_1.08fr]">
        <aside className="relative hidden min-h-[620px] overflow-hidden bg-[#17152b] p-10 text-white lg:flex lg:flex-col lg:justify-between xl:p-12">
          <div aria-hidden="true" className="absolute -right-24 -top-24 h-80 w-80 rounded-full border-[48px] border-violet-500/20" />
          <div aria-hidden="true" className="absolute -bottom-20 -left-20 h-72 w-72 rounded-full border-[36px] border-[#ff713d]/20" />
          <div className="relative">
            <Link href="/" className="inline-flex items-center gap-2 text-lg font-black tracking-[-.06em]">
              <span className="text-violet-300">RO</span> TICKETS<span className="text-[#ff713d]">.</span>
            </Link>
            <Badge tone="lime" className="mt-12 border-0">La billetterie qui rassemble</Badge>
            <h1 className="mt-6 text-5xl font-black leading-[1.02] tracking-[-.065em] xl:text-6xl">
              Vos événements.<br /><span className="text-violet-300">Votre public.</span><br />Un seul espace.
            </h1>
            <p className="mt-6 max-w-sm text-sm leading-7 text-white/60">
              Préparez vos événements, suivez vos ventes et organisez les entrées avec une expérience pensée pour le terrain.
            </p>
          </div>

          <div className="relative grid grid-cols-3 gap-3">
            {[
              { icon: CalendarDays, label: "Événements" },
              { icon: BarChart3, label: "Ventes" },
              { icon: ShieldCheck, label: "Contrôle" },
            ].map(({ icon: Icon, label }) => (
              <div key={label} className="rounded-2xl border border-white/10 bg-white/[.06] p-3">
                <Icon size={18} className="text-[#d9f36a]" aria-hidden="true" />
                <p className="mt-3 text-[11px] font-bold text-white/75">{label}</p>
              </div>
            ))}
          </div>
        </aside>

        <section className="flex min-w-0 flex-col justify-center p-6 sm:p-10 lg:p-12">
          <Link href="/" aria-label="RO TICKETS, accueil" className="inline-flex w-fit items-center gap-2 text-lg font-black tracking-[-.06em] text-[#111326] lg:hidden">
            <span className="text-violet-700">RO</span> TICKETS<span className="text-[#ff713d]">.</span>
          </Link>

          <div className="mt-8 lg:mt-0">
            <Badge tone="violet">{isRegister ? "Commencer avec RO" : "Espace organisateur"}</Badge>
            <h2 className="mt-5 text-3xl font-black tracking-[-.06em] text-[#111326] sm:text-4xl">
              {isRegister ? "Créer votre compte." : "Ravi de vous revoir."}
            </h2>
            <p className="mt-3 max-w-md text-sm leading-6 text-slate-500">
              {isRegister
                ? "Créez votre compte pour préparer et gérer vos événements."
                : "Connectez-vous pour retrouver vos événements et vos opérations."}
            </p>

            {error ? <Alert tone="danger" className="mt-6">{error}</Alert> : null}

            <form onSubmit={submit} className="mt-8 space-y-5">
              {isRegister ? (
                <label className="block text-sm font-semibold text-slate-700">
                  Nom complet
                  <Input className="mt-2" name="fullName" autoComplete="name" minLength={2} maxLength={120} placeholder="Votre nom" required />
                </label>
              ) : null}

              <label className="block text-sm font-semibold text-slate-700">
                Adresse e-mail
                <Input className="mt-2" name="email" type="email" autoComplete="email" maxLength={254} placeholder="vous@exemple.com" required />
              </label>

              <label className="block text-sm font-semibold text-slate-700">
                Mot de passe
                <Input className="mt-2" name="password" type="password" autoComplete={isRegister ? "new-password" : "current-password"} minLength={isRegister ? 12 : 1} maxLength={128} placeholder="••••••••••••" required />
                {isRegister ? <span className="mt-2 block text-xs font-normal text-slate-500">12 caractères minimum.</span> : null}
              </label>

              <Button type="submit" loading={loading} size="lg" className="w-full">
                {isRegister ? "Créer mon compte" : "Se connecter"}
                {!loading ? <ArrowUpRight size={16} aria-hidden="true" /> : null}
              </Button>
            </form>

            <p className="mt-7 text-center text-sm text-slate-500">
              {isRegister ? "Vous avez déjà un compte ?" : "Pas encore de compte ?"}{" "}
              <Link className="font-bold text-violet-700 transition hover:text-violet-900" href={isRegister ? "/login" : "/register"}>
                {isRegister ? "Se connecter" : "Créer un compte"}
              </Link>
            </p>
            <p className="mt-8 flex items-center justify-center gap-2 text-[11px] text-slate-400">
              <Ticket size={13} aria-hidden="true" /> RO TICKETS · La billetterie qui rassemble.
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
