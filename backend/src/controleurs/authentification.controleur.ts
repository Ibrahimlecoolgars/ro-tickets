import type { Request, Response } from "express";
import { lireSessionExpress } from "../middleware/session-utilisateur.js";
import { repondreSucces } from "../vues/reponse-json.js";
import { repondreErreur } from "../vues/reponse-json.js";

export async function obtenirSession(requete: Request, reponse: Response) {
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
    utilisateur: session.user,
    session: session.session,
  });
}
