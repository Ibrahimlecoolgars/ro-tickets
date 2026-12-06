import type { Response } from "express";

export function repondreSucces<T>(
  reponse: Response,
  donnees: T,
  statut = 200,
) {
  return reponse.status(statut).json({
    succes: true,
    donnees,
  });
}

export function repondreErreur(
  reponse: Response,
  code: string,
  message: string,
  statut = 500,
) {
  return reponse.status(statut).json({
    succes: false,
    erreur: { code, message },
  });
}
