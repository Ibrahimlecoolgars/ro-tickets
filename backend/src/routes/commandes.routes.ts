import { Router } from "express";
import { creerCommandePublique } from "../controleurs/commandes.controleur.js";

export const routesCommandes = Router();
routesCommandes.post("/", creerCommandePublique);
