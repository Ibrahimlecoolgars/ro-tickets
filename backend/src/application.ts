import cors from "cors";
import express, { type Request } from "express";
import helmet from "helmet";
import { environnement } from "./configuration/environnement.js";
import { gestionErreurs } from "./middleware/gestion-erreurs.js";
import { routesApi } from "./routes/index.js";
import { repondreErreur } from "./vues/reponse-json.js";
import { initialiserFournisseursPaiement } from "./configuration/initialiser-fournisseurs-paiement.js";

initialiserFournisseursPaiement();

export const application = express();

application.disable("x-powered-by");
application.use(helmet());
application.use(
  cors({
    origin: environnement.FRONTEND_URL,
    credentials: true,
  }),
);
application.use(express.json({
  limit: "1mb",
  verify: (requete, _reponse, buffer) => {
    (requete as Request & { rawBody?: Buffer }).rawBody = Buffer.from(buffer);
  },
}));
application.use((requete, reponse, suivant) => {
  const debut = Date.now();
  reponse.on("finish", () => {
    console.info({
      methode: requete.method,
      chemin: requete.path,
      statut: reponse.statusCode,
      dureeMs: Date.now() - debut,
    });
  });
  suivant();
});

application.use(environnement.API_PREFIX, routesApi);

application.use((_requete, reponse) => {
  return repondreErreur(reponse, "ROUTE_INTROUVABLE", "Cette route n'existe pas.", 404);
});

application.use(gestionErreurs);
