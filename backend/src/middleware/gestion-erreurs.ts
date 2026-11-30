import type { ErrorRequestHandler } from "express";
import { repondreErreur } from "../vues/reponse-json.js";

export const gestionErreurs: ErrorRequestHandler = (
  erreur,
  _requete,
  reponse,
  _suivant,
) => {
  const message =
    process.env.NODE_ENV === "production"
      ? "Une erreur interne est survenue."
      : erreur instanceof Error
        ? erreur.message
        : "Erreur inconnue.";

  return repondreErreur(reponse, "ERREUR_INTERNE", message, 500);
};
