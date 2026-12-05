import { requirePageRole } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";
import { AppNavigation, type NavigationItem } from "@/components/navigation/app-navigation";

export default async function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const user = await requirePageRole(["ADMIN"], "/organizer");
  const [account, grants] = await Promise.all([
    prisma.user.findUnique({ where: { id: user.id }, select: { isSuperAdmin: true } }),
    prisma.adminPermission.findMany({ where: { userId: user.id, revokedAt: null }, select: { permission: true } }),
  ]);
  const permissions = new Set(grants.map((grant) => grant.permission));
  const can = (permission: string) => Boolean(account?.isSuperAdmin || permissions.has(permission as never));
  const items: NavigationItem[] = [
    { label: "Vue d’ensemble", href: "/organizer" },
    { label: "Événements", href: "/admin/review" },
    ...(can("USERS_MANAGE") ? [{ label: "Personnes", href: "/admin/people" }] : []),
    ...(can("FINANCE_VIEW") ? [{ label: "Finances", href: "/admin/fees" }] : []),
    ...(can("REFUNDS_MANAGE") ? [{ label: "Réconciliation", href: "/admin/reconciliation" }] : []),
    ...(account?.isSuperAdmin ? [{ label: "Permissions", href: "/admin/permissions" }] : []),
  ];
  return (
    <>
      <AppNavigation items={items} userName={user.name} role={account?.isSuperAdmin ? "SUPER ADMIN" : "ADMIN"} />
      {children}
    </>
  );
}
