import { Router } from "express";
import { controlerBilletParTelephone, controlerBilletQr } from "../controleurs/controle-billets.controleur.js";
import {
  exigerAuthentification,
  exigerRole,
  sessionOptionnelle,
} from "../middleware/session-utilisateur.js";

export const routesControleBillets = Router();

routesControleBillets.post(
  "/qr",
  sessionOptionnelle,
  exigerAuthentification,
  exigerRole("ORGANIZER", "SCANNER", "ADMIN"),
  controlerBilletQr,
);

routesControleBillets.post(
  "/telephone",
  sessionOptionnelle,
  exigerAuthentification,
  exigerRole("ORGANIZER", "SCANNER", "ADMIN"),
  controlerBilletParTelephone,
);
