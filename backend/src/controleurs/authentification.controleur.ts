import type { Request, Response } from "express";
import { lireSessionExpress } from "../middleware/session-utilisateur.js";
import { repondreErreur, repondreSucces } from "../vues/reponse-json.js";

export async function obtenirSession(requete: Request, reponse: Response) {
  reponse.setHeader("Cache-Control", "no-store");

  const session = await lireSessionExpress(requete.headers);

  if (!session) {
    return repondreErreur(
      reponse,
      "SESSION_ABSENTE",
      "Aucune session active.",
      401,
    );
  }

  return repondreSucces(reponse, {
    utilisateur: {
      id: session.user.id,
      nom: session.user.name,
      email: session.user.email,
      emailVerifie: session.user.emailVerified,
      role: session.user.role,
      image: session.user.image,
    },
    session: {
      id: session.session.id,
      expireLe: session.session.expiresAt,
    },
  });
}
