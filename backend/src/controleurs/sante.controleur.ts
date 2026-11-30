import type { Request, Response } from "express";
import { prisma } from "../configuration/base-donnees.js";
import { repondreSucces } from "../vues/reponse-json.js";

export async function verifierSante(_requete: Request, reponse: Response) {
  await prisma.$queryRaw`SELECT 1`;

  return repondreSucces(reponse, {
    service: "ro-tickets-api",
    etat: "operationnel",
    baseDeDonnees: "connectee",
    horodatage: new Date().toISOString(),
    versionApi: "v1",
  });
}
