import type { Request, Response } from "express";
import { prisma } from "../configuration/base-donnees.js";
import { repondreErreur, repondreSucces } from "../vues/reponse-json.js";

type SessionUtilisateur = { user: { id: string; role?: string } };

export async function obtenirPortefeuilleOrganisateur(requete: Request, reponse: Response) {
  const session = (reponse.locals.session as SessionUtilisateur | null | undefined) ?? null;
  if (!session) return repondreErreur(reponse, "AUTHENTIFICATION_REQUISE", "Authentification requise.", 401);

  const devise = typeof requete.query.currency === "string" ? requete.query.currency.toUpperCase() : "";
  if (!/^[A-Z]{3}$/.test(devise)) {
    return repondreErreur(reponse, "DEVISE_INVALIDE", "Précise une devise ISO à trois lettres, par exemple XOF.", 400);
  }

  try {
    const portefeuille = await prisma.organizerWallet.findUnique({
      where: { organizerId_currency: { organizerId: session.user.id, currency: devise } },
      select: {
        id: true,
        currency: true,
        balance: true,
        updatedAt: true,
        entries: {
          orderBy: { createdAt: "desc" },
          take: 50,
          select: {
            id: true,
            type: true,
            amount: true,
            currency: true,
            orderId: true,
            description: true,
            createdAt: true,
          },
        },
      },
    });

    return repondreSucces(reponse, {
      currency: devise,
      balance: portefeuille?.balance ?? 0,
      updatedAt: portefeuille?.updatedAt ?? null,
      entries: portefeuille?.entries ?? [],
    });
  } catch (erreur) {
    console.error("Erreur de lecture du portefeuille organisateur :", erreur);
    return repondreErreur(reponse, "PORTEFEUILLE_INDISPONIBLE", "Impossible de consulter la réserve pour le moment.", 500);
  }
}
