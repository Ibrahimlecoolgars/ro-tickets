import { Router } from "express";
import { obtenirSyntheseOrganisateur } from "../controleurs/rapports-organisateur.controleur.js";
import {
  exigerAuthentification,
  exigerRole,
  sessionOptionnelle,
} from "../middleware/session-utilisateur.js";

export const routesRapportsOrganisateur = Router();

routesRapportsOrganisateur.use(sessionOptionnelle, exigerAuthentification, exigerRole("ORGANIZER", "ADMIN"));
routesRapportsOrganisateur.get("/summary", obtenirSyntheseOrganisateur);
