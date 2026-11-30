import { Router } from "express";
import {
  creerEvenementOrganisateur,
  listerEvenementsOrganisateur,
  obtenirEvenementOrganisateur,
} from "../controleurs/evenements-organisateur.controleur.js";
import {
  exigerAuthentification,
  exigerRole,
  sessionOptionnelle,
} from "../middleware/session-utilisateur.js";

export const routesEvenementsOrganisateur = Router();

routesEvenementsOrganisateur.use(sessionOptionnelle, exigerAuthentification, exigerRole("ORGANIZER", "ADMIN"));
routesEvenementsOrganisateur.get("/", listerEvenementsOrganisateur);
routesEvenementsOrganisateur.post("/", creerEvenementOrganisateur);
routesEvenementsOrganisateur.get("/:eventId", obtenirEvenementOrganisateur);
