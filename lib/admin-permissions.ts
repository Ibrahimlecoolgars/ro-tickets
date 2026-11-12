import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";
import type { AdminPermissionCode } from "@prisma/client";

export async function authorizeAdminPermission(
  permission: AdminPermissionCode,
  request?: Request,
) {
  if (request && !["GET", "HEAD"].includes(request.method)) {
    const origin = request.headers.get("origin");
    const appOrigin = new URL(
      process.env.BETTER_AUTH_URL ??
        process.env.APP_URL ??
        "http://localhost:3000",
    ).origin;

    if (origin && origin !== appOrigin) {
      return {
        response: NextResponse.json(
          { error: "Origine de requête non autorisée." },
          { status: 403 },
        ),
      } as const;
    }
  }

  const session = await getSession();
  if (!session) {
    return {
      response: NextResponse.json(
        { error: "Authentification requise." },
        { status: 401 },
      ),
    } as const;
  }

  if (session.user.role !== "ADMIN") {
    return {
      response: NextResponse.json(
        { error: "Accès réservé à l'administration." },
        { status: 403 },
      ),
    } as const;
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { isSuperAdmin: true },
  });

  if (!user) {
    return {
      response: NextResponse.json(
        { error: "Compte administrateur introuvable." },
        { status: 403 },
      ),
    } as const;
  }

  if (user.isSuperAdmin) return { user: session.user } as const;

  const grant = await prisma.adminPermission.findUnique({
    where: {
      userId_permission: {
        userId: session.user.id,
        permission,
      },
    },
    select: { revokedAt: true },
  });

  if (!grant || grant.revokedAt) {
    return {
      response: NextResponse.json(
        { error: "Permission administrative insuffisante." },
        { status: 403 },
      ),
    } as const;
  }

  return { user: session.user } as const;
}
