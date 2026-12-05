import Link from "next/link";
import { redirect } from "next/navigation";
import { requirePageRole } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";
import { AdminPermissionsManager } from "./admin-permissions-manager";

export default async function AdminPermissionsPage() {
  const user = await requirePageRole(["ADMIN"], "/admin/permissions");
  const owner = await prisma.user.findUnique({
    where: { id: user.id },
    select: { isSuperAdmin: true },
  });
  if (!owner?.isSuperAdmin) redirect("/organizer");

  return (
    <main className="min-h-screen bg-[#f7f7fb] px-5 py-10 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-5xl">
        <Link href="/organizer" className="text-sm font-bold text-violet-700">← Tableau de bord</Link>
        <p className="mt-10 text-xs font-black uppercase tracking-[.2em] text-red-700">RO TICKETS · SUPER ADMIN</p>
        <h1 className="mt-2 text-4xl font-black">Administration hybride</h1>
        <p className="mt-3 max-w-2xl leading-7 text-slate-600">
          Attribue aux administrateurs délégués uniquement les permissions nécessaires.
          Le SUPER ADMIN conserve tous les droits et ne peut pas être rétrogradé depuis cet écran.
        </p>
        <AdminPermissionsManager />
      </div>
    </main>
  );
}
