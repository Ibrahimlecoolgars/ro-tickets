import { Router } from "express";
import { recevoirWebhookWave } from "../controleurs/paiements-wave.controleur.js";

export const routesPaiementsWave = Router();
routesPaiementsWave.post("/webhook", recevoirWebhookWave);
