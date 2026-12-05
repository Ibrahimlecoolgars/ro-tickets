import { Router } from "express";
import { synchroniserControlesHorsLigne } from "../controleurs/synchronisation-hors-ligne.controleur.js";
import { exigerAuthentification, exigerRole, sessionOptionnelle } from "../middleware/session-utilisateur.js";

export const routesSynchronisationHorsLigne = Router();
routesSynchronisationHorsLigne.post(
  "/sync",
  sessionOptionnelle,
  exigerAuthentification,
  exigerRole("ORGANIZER", "SCANNER", "ADMIN"),
  synchroniserControlesHorsLigne,
);
