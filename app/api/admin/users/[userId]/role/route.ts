import { NextResponse } from "next/server";
import { authorizeAdminPermission } from "@/lib/admin-permissions";
import { prisma } from "@/lib/prisma";
import { isManagedUserRole } from "@/src/lib/security/roles.mjs";

export const runtime = "nodejs";
type RouteContext = { params: Promise<{ userId: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const access = await authorizeAdminPermission("USERS_MANAGE", request);
  if ("response" in access) return access.response;
  const { userId } = await context.params;
  if (!userId || userId === access.user.id) {
    return NextResponse.json({ error: "Impossible de modifier ton propre rôle." }, { status: 400 });
  }

  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  const role = body && typeof body === "object" ? (body as Record<string, unknown>).role : null;
  if (!isManagedUserRole(role)) {
    return NextResponse.json({ error: "Rôle invalide. Le rôle ADMIN doit être attribué par une procédure opérateur séparée." }, { status: 400 });
  }
  const nextRole = role as "CUSTOMER" | "ORGANIZER" | "SCANNER";

  const current = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, role: true } });
  if (!current) return NextResponse.json({ error: "Utilisateur introuvable." }, { status: 404 });
  if (current.role === "ADMIN") return NextResponse.json({ error: "Les comptes ADMIN sont protégés contre les changements de rôle depuis l’application." }, { status: 403 });
  if (current.role === nextRole) return NextResponse.json({ user: current, unchanged: true });

  const updated = await prisma.$transaction(async (tx) => {
    const user = await tx.user.update({ where: { id: userId }, data: { role: nextRole }, select: { id: true, email: true, role: true } });
    const now = new Date();
    await tx.eventAgent.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } });
    await tx.offlineDevice.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } });
    await tx.session.deleteMany({ where: { userId } });
    await tx.auditLog.create({
      data: {
        actorId: access.user.id,
        action: "USER_ROLE_CHANGED",
        entityType: "User",
        entityId: userId,
        metadata: { previousRole: current.role, newRole: nextRole },
      },
    });
    return user;
  });

  return NextResponse.json({ user: updated, requiresSignIn: true });
}
