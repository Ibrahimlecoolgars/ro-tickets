import { Router } from "express";
import {
  confirmerEncaissementEspeces,
  listerCommandesEspecesEnAttente,
} from "../controleurs/commandes-especes.controleur.js";
import {
  exigerAuthentification,
  exigerRole,
  sessionOptionnelle,
} from "../middleware/session-utilisateur.js";

export const routesCommandesEspeces = Router();

routesCommandesEspeces.use(sessionOptionnelle, exigerAuthentification, exigerRole("ORGANIZER", "ADMIN"));
routesCommandesEspeces.get("/en-attente", listerCommandesEspecesEnAttente);
routesCommandesEspeces.post("/:orderId/confirmer", confirmerEncaissementEspeces);
