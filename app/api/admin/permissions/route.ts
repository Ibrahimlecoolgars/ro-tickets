import { NextResponse } from "next/server";
import { AdminPermissionCode } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeSuperAdmin } from "@/lib/admin-permissions";

export const runtime = "nodejs";
const validPermissions = new Set<string>(Object.values(AdminPermissionCode));

export async function GET(request: Request) {
  const access = await authorizeSuperAdmin(request);
  if ("response" in access) return access.response;
  const admins = await prisma.user.findMany({
    where: { role: "ADMIN" },
    select: {
      id: true, fullName: true, email: true, isSuperAdmin: true,
      adminPermissions: { where: { revokedAt: null }, select: { permission: true, createdAt: true } },
    },
    orderBy: { createdAt: "asc" },
  });
  return NextResponse.json({ admins }, { headers: { "Cache-Control": "no-store, private" } });
}

export async function POST(request: Request) {
  const access = await authorizeSuperAdmin(request);
  if ("response" in access) return access.response;
  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  const input = body as Record<string, unknown>;
  const userId = typeof input.userId === "string" ? input.userId : "";
  const permission = typeof input.permission === "string" ? input.permission : "";
  if (!userId || !validPermissions.has(permission)) return NextResponse.json({ error: "Utilisateur ou permission invalide." }, { status: 400 });
  const target = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true, isSuperAdmin: true } });
  if (!target || target.role !== "ADMIN" || target.isSuperAdmin) return NextResponse.json({ error: "La permission ne peut être attribuée qu'à un administrateur délégué." }, { status: 400 });
  const grant = await prisma.$transaction(async (tx) => {
    const result = await tx.adminPermission.upsert({
      where: { userId_permission: { userId, permission: permission as AdminPermissionCode } },
      create: { userId, permission: permission as AdminPermissionCode, grantedById: access.user.id },
      update: { revokedAt: null, grantedById: access.user.id },
    });
    await tx.auditLog.create({ data: { actorId: access.user.id, action: "ADMIN_PERMISSION_GRANTED", entityType: "User", entityId: userId, metadata: { permission } } });
    return result;
  });
  return NextResponse.json({ permission: grant.permission }, { status: 201 });
}

export async function PATCH(request: Request) {
  const access = await authorizeSuperAdmin(request);
  if ("response" in access) return access.response;
  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  const input = body as Record<string, unknown>;
  const userId = typeof input.userId === "string" ? input.userId : "";
  const permission = typeof input.permission === "string" ? input.permission : "";
  if (!userId || !validPermissions.has(permission)) return NextResponse.json({ error: "Utilisateur ou permission invalide." }, { status: 400 });
  const revoked = await prisma.$transaction(async (tx) => {
    const result = await tx.adminPermission.updateMany({
      where: { userId, permission: permission as AdminPermissionCode, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (result.count) await tx.auditLog.create({
      data: { actorId: access.user.id, action: "ADMIN_PERMISSION_REVOKED", entityType: "User", entityId: userId, metadata: { permission } },
    });
    return result.count;
  });
  return NextResponse.json({ revoked });
}
