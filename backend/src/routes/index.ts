import { Router } from "express";
import { routesSante } from "./sante.routes.js";
import { routesAuthentification } from "./auth.routes.js";
import { routesEvenements } from "./evenements.routes.js";
import { routesEvenementsOrganisateur } from "./evenements-organisateur.routes.js";
import { routesCommandes } from "./commandes.routes.js";
import { routesPaiementsWave } from "./paiements-wave.routes.js";
import { routesCommandesEspeces } from "./commandes-especes.routes.js";
import { routesPortefeuilleOrganisateur } from "./portefeuille-organisateur.routes.js";
import { routesControleBillets } from "./controle-billets.routes.js";
import { routesSynchronisationHorsLigne } from "./synchronisation-hors-ligne.routes.js";
import { routesAppareilsHorsLigne } from "./appareils-hors-ligne.routes.js";
import { routesRapportsOrganisateur } from "./rapports-organisateur.routes.js";

export const routesApi = Router();

routesApi.use("/sante", routesSante);
routesApi.use("/auth", routesAuthentification);
routesApi.use("/evenements", routesEvenements);
routesApi.use("/organisateur/evenements", routesEvenementsOrganisateur);
routesApi.use("/commandes", routesCommandes);
routesApi.use("/paiements/wave", routesPaiementsWave);
routesApi.use("/organisateur/commandes-especes", routesCommandesEspeces);
routesApi.use("/organisateur/portefeuille", routesPortefeuilleOrganisateur);
routesApi.use("/organisateur/rapports", routesRapportsOrganisateur);
routesApi.use("/organisateur/controle-billets", routesControleBillets);
routesApi.use("/organisateur/hors-ligne", routesSynchronisationHorsLigne);
routesApi.use("/organisateur/hors-ligne", routesAppareilsHorsLigne);
