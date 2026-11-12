import { requirePageRole } from "@/lib/auth-guard";

export default async function AdminReviewLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  await requirePageRole(["ADMIN"], "/admin/review");
  return children;
}
