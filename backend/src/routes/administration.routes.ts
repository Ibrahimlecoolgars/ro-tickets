import { Router } from "express";
import {
  examinerEvenement,
  listerEvenementsAExaminer,
} from "../controleurs/evenements-administration.controleur.js";
import {
  listerFraisPlateforme,
  modifierFraisPlateforme,
} from "../controleurs/frais-plateforme.controleur.js";
import { exigerPermissionAdministrateur } from "../middleware/autorisation-administrateur.js";
import {
  exigerAuthentification,
  exigerRole,
  sessionOptionnelle,
} from "../middleware/session-utilisateur.js";

export const routesAdministration = Router();

routesAdministration.use(sessionOptionnelle, exigerAuthentification, exigerRole("ADMIN"));
routesAdministration.get("/events", exigerPermissionAdministrateur("EVENTS_REVIEW"), listerEvenementsAExaminer);
routesAdministration.patch("/events/:id/review", exigerPermissionAdministrateur("EVENTS_REVIEW"), examinerEvenement);
routesAdministration.get("/fees", exigerPermissionAdministrateur("SETTINGS_MANAGE"), listerFraisPlateforme);
routesAdministration.put("/fees", exigerPermissionAdministrateur("SETTINGS_MANAGE"), modifierFraisPlateforme);
