import { requirePageRole } from "@/lib/auth-guard";

export default async function OrganizerLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  await requirePageRole(["ORGANIZER", "SCANNER", "ADMIN"]);
  return children;
}
