import { application } from "./application.js";
import { environnement } from "./configuration/environnement.js";
import { fermerConnexionBaseDeDonnees } from "./configuration/base-donnees.js";

const serveur = application.listen(environnement.PORT, () => {
  console.info(
    `RO TICKETS API démarrée sur http://localhost:${environnement.PORT}${environnement.API_PREFIX}`,
  );
});

let arretEnCours = false;

function arreterProprement(signal: string) {
  if (arretEnCours) return;
  arretEnCours = true;
  console.info(`Signal ${signal} reçu : arrêt du serveur...`);

  serveur.close(async (erreur) => {
    try {
      await fermerConnexionBaseDeDonnees();
    } catch (erreurBase) {
      console.error("Erreur pendant la fermeture de PostgreSQL.", erreurBase);
      process.exitCode = 1;
    }

    if (erreur) {
      console.error("Erreur pendant l'arrêt du serveur.", erreur);
      process.exitCode = 1;
    }

    process.exit();
  });
}

process.once("SIGINT", () => arreterProprement("SIGINT"));
process.once("SIGTERM", () => arreterProprement("SIGTERM"));
