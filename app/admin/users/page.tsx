import Link from "next/link";
import { requirePageRole } from "@/lib/auth-guard";
import { UserRoleManager } from "./user-role-manager";

export default async function AdminUsersPage() {
  await requirePageRole(["ADMIN"], "/admin/users");
  return (
    <main className="min-h-screen bg-[#f7f7fb] px-5 py-10 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-4xl">
        <Link href="/organizer" className="text-sm font-bold text-violet-700">← Tableau de bord</Link>
        <p className="mt-10 text-xs font-black uppercase tracking-[.2em] text-red-700">RO TICKETS · ADMIN</p>
        <h1 className="mt-2 text-4xl font-black">Utilisateurs et rôles</h1>
        <p className="mt-3 max-w-2xl leading-7 text-slate-600">Les changements de rôle ferment les sessions et révoquent les affectations et appareils de contrôle existants. Le rôle ADMIN ne peut pas être attribué depuis cet écran.</p>
        <UserRoleManager />
      </div>
    </main>
  );
}
