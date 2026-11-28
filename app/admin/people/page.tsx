import { redirect } from "next/navigation";
import { requirePageRole } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";

export default async function AdminPeoplePage() {
  const user = await requirePageRole(["ADMIN"], "/admin/people");
  const [account, grant] = await Promise.all([
    prisma.user.findUnique({ where: { id: user.id }, select: { isSuperAdmin: true } }),
    prisma.adminPermission.findUnique({
      where: { userId_permission: { userId: user.id, permission: "USERS_MANAGE" } },
      select: { revokedAt: true },
    }),
  ]);
  if (!account?.isSuperAdmin && (!grant || grant.revokedAt)) redirect("/organizer");

  const [accounts, guestCustomers] = await Promise.all([
    prisma.user.findMany({
      select: {
        id: true, fullName: true, firstName: true, lastName: true,
        email: true, phoneE164: true, role: true, createdAt: true,
        customerProfile: { select: { id: true, _count: { select: { orders: true } } } },
        _count: { select: { eventAgentAssignments: true, events: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    prisma.customer.findMany({
      where: { userId: null },
      select: { id: true, fullName: true, phoneE164: true, email: true, createdAt: true, _count: { select: { orders: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
  ]);

  return (
    <main className="min-h-screen bg-[#f7f7fb] px-4 py-8 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-6xl">
        <p className="text-xs font-black uppercase tracking-[.2em] text-violet-700">RO TICKETS · RÉFÉRENTIEL</p>
        <h1 className="mt-2 text-3xl font-black sm:text-4xl">Personnes</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
          Une vue centrale des comptes et des clients invités. Un client invité reste distinct d’un compte jusqu’à ce qu’un rattachement soit confirmé par une vérification d’identité.
        </p>

        <section className="mt-8 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div><h2 className="font-bold">Comptes RO TICKETS</h2><p className="text-xs text-slate-500">Organisateurs, clients inscrits, agents et administrateurs</p></div>
            <span className="rounded-full bg-violet-50 px-3 py-1 text-sm font-bold text-violet-800">{accounts.length}</span>
          </div>
          <div className="divide-y divide-slate-100">
            {accounts.map((person) => (
              <article key={person.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{person.firstName || person.lastName ? [person.firstName, person.lastName].filter(Boolean).join(" ") : person.fullName}</p>
                  <p className="break-all text-sm text-slate-500">{person.email}{person.phoneE164 ? ` · ${person.phoneE164}` : ""}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full bg-slate-100 px-3 py-1 font-bold">{person.role}</span>
                  {person.customerProfile && <span className="rounded-full bg-emerald-50 px-3 py-1 font-semibold text-emerald-800">Client · {person.customerProfile._count.orders} achats</span>}
                  {person._count.events > 0 && <span className="text-slate-500">{person._count.events} événement(s)</span>}
                  {person._count.eventAgentAssignments > 0 && <span className="text-slate-500">{person._count.eventAgentAssignments} affectation(s)</span>}
                </div>
              </article>
            ))}
            {accounts.length === 0 && <p className="px-5 py-8 text-sm text-slate-500">Aucun compte enregistré.</p>}
          </div>
        </section>

        <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div><h2 className="font-bold">Clients invités</h2><p className="text-xs text-slate-500">Achats effectués sans compte utilisateur associé</p></div>
            <span className="rounded-full bg-orange-50 px-3 py-1 text-sm font-bold text-orange-800">{guestCustomers.length}</span>
          </div>
          <div className="divide-y divide-slate-100">
            {guestCustomers.map((person) => (
              <article key={person.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div className="min-w-0">
                  <p className="font-semibold">{person.fullName || "Client sans nom"}</p>
                  <p className="break-all text-sm text-slate-500">{person.phoneE164}{person.email ? ` · ${person.email}` : ""}</p>
                </div>
                <span className="text-xs text-slate-500">{person._count.orders} commande(s)</span>
              </article>
            ))}
            {guestCustomers.length === 0 && <p className="px-5 py-8 text-sm text-slate-500">Aucun client invité.</p>}
          </div>
        </section>
        <p className="mt-4 text-xs leading-5 text-slate-500">Affichage limité aux 100 comptes et 100 clients invités les plus récents. Les rattachements de comptes seront activés uniquement avec une preuve de contrôle du numéro de téléphone ou du compte concerné.</p>
      </div>
    </main>
  );
}
