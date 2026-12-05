import { Router } from "express";
import { obtenirSyntheseOrganisateur } from "../controleurs/rapports-organisateur.controleur.js";
import {
  ajouterAmbassadeurEvenement,
  listerAmbassadeursEvenement,
  retirerAmbassadeurEvenement,
} from "../controleurs/ambassadeurs-evenement.controleur.js";
import {
  ajouterAgentEvenement,
  listerAgentsEvenement,
  retirerAgentEvenement,
} from "../controleurs/agents-evenement.controleur.js";
import {
  creerEvenementOrganisateur,
  listerEvenementsOrganisateur,
  modifierEvenementOrganisateur,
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
routesEvenementsOrganisateur.patch("/:eventId", modifierEvenementOrganisateur);

routesEvenementsOrganisateur.get("/:eventId/agents", listerAgentsEvenement);
routesEvenementsOrganisateur.post("/:eventId/agents", ajouterAgentEvenement);
routesEvenementsOrganisateur.delete("/:eventId/agents", retirerAgentEvenement);

routesEvenementsOrganisateur.get("/:eventId/ambassadors", listerAmbassadeursEvenement);
routesEvenementsOrganisateur.post("/:eventId/ambassadors", ajouterAmbassadeurEvenement);
routesEvenementsOrganisateur.delete("/:eventId/ambassadors", retirerAmbassadeurEvenement);

routesEvenementsOrganisateur.get("/rapports/summary", obtenirSyntheseOrganisateur);
