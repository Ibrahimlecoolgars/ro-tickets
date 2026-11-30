import { Router } from "express";
import { initialiserPaiementWave, recevoirWebhookWave } from "../controleurs/paiements-wave.controleur.js";

export const routesPaiementsWave = Router();
routesPaiementsWave.post("/:reference/initialiser", initialiserPaiementWave);
routesPaiementsWave.post("/webhook", recevoirWebhookWave);
