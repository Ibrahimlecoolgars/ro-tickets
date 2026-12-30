import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";
import type { AdminPermissionCode } from "@prisma/client";
import { isAllowedMutationOrigin } from "@/lib/api-origin-guard.mjs";
import { hasAdminPermission } from "@/lib/admin-permission-check.mjs";

async function getAdminContext(request?: Request) {
  if (
    request &&
    !isAllowedMutationOrigin(
      request,
      process.env.BETTER_AUTH_URL ?? process.env.APP_URL ?? "http://localhost:3000",
    )
  ) {
    return { response: NextResponse.json({ error: "Origine de requête non autorisée." }, { status: 403 }) } as const;
  }

  const session = await getSession();
  if (!session) {
    return { response: NextResponse.json({ error: "Authentification requise." }, { status: 401 }) } as const;
  }
  if (session.user.role !== "ADMIN") {
    return { response: NextResponse.json({ error: "Accès réservé à l'administration." }, { status: 403 }) } as const;
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { isSuperAdmin: true },
  });
  if (!user) {
    return { response: NextResponse.json({ error: "Compte administrateur introuvable." }, { status: 403 }) } as const;
  }
  return { user: session.user, isSuperAdmin: user.isSuperAdmin } as const;
}

export async function authorizeAdminPermission(permission: AdminPermissionCode, request?: Request) {
  const context = await getAdminContext(request);
  if ("response" in context) return context;
  if (permission === "REFUNDS_MANAGE") {
    return { response: NextResponse.json({ error: "La gestion des remboursements est désactivée." }, { status: 403 }) } as const;
  }
  if (context.isSuperAdmin) return { user: context.user } as const;

  const grant = await prisma.adminPermission.findUnique({
    where: { userId_permission: { userId: context.user.id, permission } },
    select: { revokedAt: true },
  });
  if (!hasAdminPermission(context.isSuperAdmin, grant)) {
    return { response: NextResponse.json({ error: "Permission administrative insuffisante." }, { status: 403 }) } as const;
  }
  return { user: context.user } as const;
}

export async function authorizeSuperAdmin(request?: Request) {
  const context = await getAdminContext(request);
  if ("response" in context) return context;
  if (!context.isSuperAdmin) {
    return { response: NextResponse.json({ error: "Cette opération est réservée au SUPER ADMIN." }, { status: 403 }) } as const;
  }
  return { user: context.user } as const;
}
