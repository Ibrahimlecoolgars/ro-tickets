import { Router } from "express";
import { obtenirSession } from "../controleurs/authentification.controleur.js";

export const routesAuthentification = Router();

routesAuthentification.get("/session", obtenirSession);
