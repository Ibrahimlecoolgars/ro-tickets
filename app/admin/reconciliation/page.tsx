import { requirePageRole } from "@/lib/auth-guard";
import { PaymentReconciliationManager } from "./payment-reconciliation-manager";

export default async function PaymentReconciliationPage() {
  await requirePageRole(["ADMIN"], "/admin/reconciliation");
  return (
    <main className="min-h-screen bg-[#f7f7fb] px-5 py-10 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-6xl">
        <p className="text-xs font-black uppercase tracking-[.2em] text-amber-700">RO TICKETS · FINANCE</p>
        <h1 className="mt-2 text-4xl font-black">Paiements à réconcilier</h1>
        <p className="mt-3 max-w-3xl leading-7 text-slate-600">
          Suivi des paiements Wave encaissés après expiration d’une réservation ou sans stock disponible.
          Rembourse chaque paiement depuis Wave ou clôture le dossier après traitement externe documenté.
        </p>
        <PaymentReconciliationManager />
      </div>
    </main>
  );
}
