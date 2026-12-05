import { Router } from "express";
import {
  examinerEvenement,
  listerEvenementsAExaminer,
} from "../controleurs/evenements-administration.controleur.js";
import {
  listerFraisPlateforme,
  modifierFraisPlateforme,
} from "../controleurs/frais-plateforme.controleur.js";
import {
  attribuerPermissionAdministrateur,
  listerPermissionsAdministrateurs,
  revoquerPermissionAdministrateur,
} from "../controleurs/permissions-administration.controleur.js";
import {
  modifierRoleUtilisateur,
  rechercherUtilisateurs,
} from "../controleurs/utilisateurs-administration.controleur.js";
import {
  exigerPermissionAdministrateur,
  exigerSuperAdministrateur,
} from "../middleware/autorisation-administrateur.js";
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
routesAdministration.get("/users", exigerPermissionAdministrateur("USERS_MANAGE"), rechercherUtilisateurs);
routesAdministration.patch("/users/:userId/role", exigerPermissionAdministrateur("USERS_MANAGE"), modifierRoleUtilisateur);
routesAdministration.get("/permissions", exigerSuperAdministrateur, listerPermissionsAdministrateurs);
routesAdministration.post("/permissions", exigerSuperAdministrateur, attribuerPermissionAdministrateur);
routesAdministration.patch("/permissions", exigerSuperAdministrateur, revoquerPermissionAdministrateur);
