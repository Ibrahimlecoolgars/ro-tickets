import { Router } from "express";
import { consulterBilletsCommandePrivee } from "../controleurs/billets-prives.controleur.js";

export const routesBilletsPrives = Router();
routesBilletsPrives.get("/:reference/billets", consulterBilletsCommandePrivee);
