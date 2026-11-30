import cors from "cors";
import express from "express";
import helmet from "helmet";
import pinoHttp from "pino-http";
import { environnement } from "./configuration/environnement.js";
import { gestionErreurs } from "./middleware/gestion-erreurs.js";
import { routesApi } from "./routes/index.js";
import { repondreErreur } from "./vues/reponse-json.js";

export const application = express();

application.disable("x-powered-by");
application.use(helmet());
application.use(
  cors({
    origin: environnement.FRONTEND_URL,
    credentials: true,
  }),
);
application.use(express.json({ limit: "1mb" }));
application.use(pinoHttp());

application.use(environnement.API_PREFIX, routesApi);

application.use((_requete, reponse) => {
  return repondreErreur(reponse, "ROUTE_INTROUVABLE", "Cette route n'existe pas.", 404);
});

application.use(gestionErreurs);
