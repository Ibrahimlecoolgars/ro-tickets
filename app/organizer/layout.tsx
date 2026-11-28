import { requirePageRole } from "@/lib/auth-guard";
import { AppNavigation, type NavigationItem } from "@/components/navigation/app-navigation";

export default async function OrganizerLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const user = await requirePageRole(["ORGANIZER", "SCANNER", "ADMIN"]);
  const items: NavigationItem[] = user.role === "SCANNER"
    ? [{ label: "Contrôle", href: "/organizer/check-in" }]
    : [
        { label: "Vue d’ensemble", href: "/organizer" },
        { label: "Événements", href: "/organizer/events" },
        { label: "Clients", href: "/organizer/customers" },
        { label: "Équipe", href: "/organizer/agents" },
        { label: "Ventes", href: "/organizer/cash-sales" },
        { label: "Contrôle", href: "/organizer/check-in" },
      ];
  return (
    <>
      <AppNavigation items={items} userName={user.name} role={user.role} />
      {children}
    </>
  );
}
