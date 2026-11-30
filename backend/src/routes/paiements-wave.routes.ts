import { Router } from "express";
import {
  initialiserPaiementWave,
  initialiserRechargePortefeuilleWave,
  recevoirWebhookWave,
} from "../controleurs/paiements-wave.controleur.js";
import {
  exigerAuthentification,
  exigerRole,
  sessionOptionnelle,
} from "../middleware/session-utilisateur.js";

export const routesPaiementsWave = Router();
routesPaiementsWave.post("/:reference/initialiser", initialiserPaiementWave);
routesPaiementsWave.post("/webhook", recevoirWebhookWave);
routesPaiementsWave.post(
  "/portefeuille/recharger",
  sessionOptionnelle,
  exigerAuthentification,
  exigerRole("ORGANIZER"),
  initialiserRechargePortefeuilleWave,
);
