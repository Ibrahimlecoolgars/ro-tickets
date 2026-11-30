import { application } from "./application.js";
import { environnement } from "./configuration/environnement.js";

const serveur = application.listen(environnement.PORT, () => {
  console.info(
    `RO TICKETS API démarrée sur http://localhost:${environnement.PORT}${environnement.API_PREFIX}`,
  );
});

function arreterProprement(signal: string) {
  console.info(`Signal ${signal} reçu : arrêt du serveur...`);
  serveur.close((erreur) => {
    if (erreur) {
      console.error("Erreur pendant l'arrêt du serveur.", erreur);
      process.exit(1);
    }
    process.exit(0);
  });
}

process.on("SIGINT", () => arreterProprement("SIGINT"));
process.on("SIGTERM", () => arreterProprement("SIGTERM"));
