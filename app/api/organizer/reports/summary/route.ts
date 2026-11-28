import { NextResponse } from "next/server";
import { authorizeApiRole } from "@/lib/auth-guard";
import { getOrganizerSummary } from "@/src/lib/reports/organizer-summary";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const access = await authorizeApiRole(["ORGANIZER", "ADMIN"], request);
  if ("response" in access) return access.response;

  try {
    const summary = await getOrganizerSummary(access.user);
    return NextResponse.json({
      stats: summary.stats,
      revenue: summary.revenue.map(({ currency, total }) => ({
        currency,
        amount: (total ?? BigInt(0)).toString(),
      })),
      events: summary.events,
      dailySales: summary.dailySales,
      generatedAt: summary.generatedAt.toISOString(),
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Erreur de génération du rapport organisateur :", error);
    return NextResponse.json({ error: "Impossible de générer le rapport." }, { status: 500 });
  }
}
