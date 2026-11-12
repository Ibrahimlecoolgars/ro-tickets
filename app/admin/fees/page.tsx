import Link from "next/link";
import { requirePageRole } from "@/lib/auth-guard";
import { FeeSettingsManager } from "./fee-settings-manager";

export default async function AdminFeesPage() {
  await requirePageRole(["ADMIN"], "/admin/fees");
  return (
    <main className="min-h-screen bg-[#f7f7fb] px-5 py-10 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-4xl">
        <Link href="/organizer" className="text-sm font-bold text-violet-700">← Tableau de bord</Link>
        <p className="mt-10 text-xs font-black uppercase tracking-[.2em] text-red-700">RO TICKETS · FINANCE</p>
        <h1 className="mt-2 text-4xl font-black">Commissions par devise</h1>
        <p className="mt-3 max-w-2xl leading-7 text-slate-600">
          Configure le montant fixe prélevé sur l'organisateur pour chaque billet payé.
          Le client ne paie aucun supplément de commission.
        </p>
        <FeeSettingsManager />
      </div>
    </main>
  );
}
