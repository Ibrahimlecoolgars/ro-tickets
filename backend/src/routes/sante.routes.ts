import { Router } from "express";
import { verifierSante } from "../controleurs/sante.controleur.js";

export const routesSante = Router();

routesSante.get("/", verifierSante);
