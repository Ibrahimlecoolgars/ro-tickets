import { Router } from "express";
import {
  creerAppareilHorsLigne,
  listerAppareilsHorsLigne,
  revoquerAppareilHorsLigne,
  telechargerManifesteHorsLigne,
} from "../controleurs/appareils-hors-ligne.controleur.js";
import { exigerAuthentification, exigerRole, sessionOptionnelle } from "../middleware/session-utilisateur.js";

export const routesAppareilsHorsLigne = Router();
routesAppareilsHorsLigne.use(sessionOptionnelle, exigerAuthentification, exigerRole("ORGANIZER", "SCANNER", "ADMIN"));
routesAppareilsHorsLigne.get("/devices", listerAppareilsHorsLigne);
routesAppareilsHorsLigne.post("/devices", creerAppareilHorsLigne);
routesAppareilsHorsLigne.delete("/devices/:deviceId", revoquerAppareilHorsLigne);
routesAppareilsHorsLigne.get("/manifest", telechargerManifesteHorsLigne);
