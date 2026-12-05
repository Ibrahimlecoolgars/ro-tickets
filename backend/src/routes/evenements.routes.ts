import { Router } from "express";
import { listerEvenementsPublics, obtenirEvenementPublic } from "../controleurs/evenements.controleur.js";

export const routesEvenements = Router();

routesEvenements.get("/", listerEvenementsPublics);
routesEvenements.get("/:slug", obtenirEvenementPublic);
