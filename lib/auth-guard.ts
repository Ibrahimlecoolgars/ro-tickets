import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";

export type AppRole = "CUSTOMER" | "ORGANIZER" | "SCANNER" | "ADMIN";

export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}

export async function requirePageRole(
  roles: AppRole[],
  signInNext = "/organizer"
) {
  const session = await getSession();

  if (!session) {
    redirect(`/login?next=${encodeURIComponent(signInNext)}`);
  }

  if (!roles.includes(session.user.role as AppRole)) {
    redirect("/");
  }

  return session.user;
}

export async function authorizeApiRole(roles: AppRole[], request?: Request) {
  if (request && !["GET", "HEAD"].includes(request.method)) {
    const origin = request.headers.get("origin");
    const appOrigin = new URL(
      process.env.BETTER_AUTH_URL ??
        process.env.APP_URL ??
        "http://localhost:3000"
    ).origin;

    if (origin && origin !== appOrigin) {
      return {
        response: NextResponse.json(
          { error: "Origine de requête non autorisée." },
          { status: 403 }
        ),
      } as const;
    }
  }

  const session = await getSession();

  if (!session) {
    return {
      response: NextResponse.json(
        { error: "Authentification requise." },
        { status: 401 }
      ),
    } as const;
  }

  if (!roles.includes(session.user.role as AppRole)) {
    return {
      response: NextResponse.json(
        { error: "Accès refusé." },
        { status: 403 }
      ),
    } as const;
  }

  return { user: session.user } as const;
}
