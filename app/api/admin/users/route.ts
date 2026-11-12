import { NextResponse } from "next/server";
import { authorizeAdminPermission } from "@/lib/admin-permissions";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const access = await authorizeAdminPermission("USERS_MANAGE", request);
  if ("response" in access) return access.response;
  const url = new URL(request.url);
  const search = (url.searchParams.get("q") ?? "").trim().slice(0, 100);
  const users = await prisma.user.findMany({
    where: search ? {
      OR: [
        { email: { contains: search, mode: "insensitive" } },
        { fullName: { contains: search, mode: "insensitive" } },
      ],
    } : {},
    select: { id: true, email: true, fullName: true, role: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return NextResponse.json({ users: users.map((user) => ({ ...user, createdAt: user.createdAt.toISOString() })) }, {
    headers: { "Cache-Control": "no-store, private" },
  });
}
