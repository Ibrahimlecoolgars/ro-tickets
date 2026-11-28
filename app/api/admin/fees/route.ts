import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeAdminPermission } from "@/lib/admin-permissions";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const access = await authorizeAdminPermission("SETTINGS_MANAGE", request);
  if ("response" in access) return access.response;
  const settings = await prisma.platformFeeSetting.findMany({ orderBy: { currency: "asc" } });
  return NextResponse.json({ settings }, { headers: { "Cache-Control": "no-store, private" } });
}

export async function PUT(request: Request) {
  const access = await authorizeAdminPermission("SETTINGS_MANAGE", request);
  if ("response" in access) return access.response;
  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  const input = body as Record<string, unknown>;
  const currency = typeof input.currency === "string" ? input.currency.trim().toUpperCase() : "";
  const amountPerTicket = input.amountPerTicket;
  const active = input.active;
  if (!/^[A-Z]{3}$/.test(currency) || !Number.isSafeInteger(amountPerTicket) ||
      Number(amountPerTicket) < 0 || Number(amountPerTicket) > 1000000 ||
      typeof active !== "boolean") {
    return NextResponse.json({ error: "Devise ISO à 3 lettres, commission entière entre 0 et 1 000 000 et statut actif requis." }, { status: 400 });
  }
  const normalizedAmount = Number(amountPerTicket);
  const setting = await prisma.$transaction(async (tx) => {
    const saved = await tx.platformFeeSetting.upsert({
      where: { currency },
      create: { currency, amountPerTicket: normalizedAmount, active },
      update: { amountPerTicket: Number(amountPerTicket), active },
    });
    await tx.auditLog.create({
      data: {
        actorId: access.user.id,
        action: "PLATFORM_FEE_SETTING_UPDATED",
        entityType: "PlatformFeeSetting",
        entityId: saved.id,
        metadata: { currency, amountPerTicket: normalizedAmount, active },
      },
    });
    return saved;
  });
  return NextResponse.json({ setting });
}
