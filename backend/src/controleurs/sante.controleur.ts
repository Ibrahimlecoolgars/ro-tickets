import type { Request, Response } from "express";
import { repondreSucces } from "../vues/reponse-json.js";

export function verifierSante(_requete: Request, reponse: Response) {
  return repondreSucces(reponse, {
    service: "ro-tickets-api",
    etat: "operationnel",
    horodatage: new Date().toISOString(),
    versionApi: "v1",
  });
}
