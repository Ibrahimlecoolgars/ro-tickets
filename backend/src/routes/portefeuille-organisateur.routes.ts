import { Router } from "express";
import { obtenirPortefeuilleOrganisateur } from "../controleurs/portefeuille-organisateur.controleur.js";
import { exigerAuthentification, exigerRole, sessionOptionnelle } from "../middleware/session-utilisateur.js";

export const routesPortefeuilleOrganisateur = Router();
routesPortefeuilleOrganisateur.use(sessionOptionnelle, exigerAuthentification, exigerRole("ORGANIZER"));
routesPortefeuilleOrganisateur.get("/", obtenirPortefeuilleOrganisateur);
