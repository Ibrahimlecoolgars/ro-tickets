/**
 * Machine à états pure du cycle de vie TEST/PRODUCTION.
 *
 * Ce module ne lit aucune variable d'environnement et n'effectue aucun accès
 * réseau ou base de données. Il constitue la règle métier centrale à réutiliser
 * par le service persistant et les contrôleurs Super Admin.
 */

export type EtatCycleEnvironnement =
  | "TEST_READY"
  | "TEST_ACTIVE"
  | "PRODUCTION_READY"
  | "PRODUCTION_LOCKED";

export type ActionCycleEnvironnement =
  | { type: "ACTIVER_TEST"; acteurId: string }
  | { type: "ARRETER_ET_REINITIALISER_TEST"; acteurId: string }
  | { type: "VALIDER_PRE_REQUIS_PRODUCTION"; acteurId: string }
  | { type: "ENGAGER_PRODUCTION"; acteurId: string; confirmationExplicite: true };

export interface TransitionCycleEnvironnement {
  etatPrecedent: EtatCycleEnvironnement;
  nouvelEtat: EtatCycleEnvironnement;
  action: ActionCycleEnvironnement["type"];
  acteurId: string;
}

export class TransitionEnvironnementRefusee extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TransitionEnvironnementRefusee";
  }
}

const transitionsAutorisees: Record<
  EtatCycleEnvironnement,
  Partial<Record<ActionCycleEnvironnement["type"], EtatCycleEnvironnement>>
> = {
  TEST_READY: {
    ACTIVER_TEST: "TEST_ACTIVE",
    VALIDER_PRE_REQUIS_PRODUCTION: "PRODUCTION_READY",
  },
  TEST_ACTIVE: {
    ARRETER_ET_REINITIALISER_TEST: "TEST_READY",
  },
  PRODUCTION_READY: {
    ENGAGER_PRODUCTION: "PRODUCTION_LOCKED",
  },
  PRODUCTION_LOCKED: {},
};

/**
 * Calcule une transition sans effet de bord.
 * La persistance et l'audit doivent être effectués atomiquement par l'appelant.
 */
export function calculerTransitionEnvironnement(
  etatActuel: EtatCycleEnvironnement,
  action: ActionCycleEnvironnement,
): TransitionCycleEnvironnement {
  if (!action.acteurId.trim()) {
    throw new TransitionEnvironnementRefusee("ACTEUR_OBLIGATOIRE");
  }

  if (
    action.type === "ENGAGER_PRODUCTION" &&
    action.confirmationExplicite !== true
  ) {
    throw new TransitionEnvironnementRefusee("CONFIRMATION_PRODUCTION_OBLIGATOIRE");
  }

  const nouvelEtat = transitionsAutorisees[etatActuel]?.[action.type];
  if (!nouvelEtat) {
    throw new TransitionEnvironnementRefusee(
      `TRANSITION_INTERDITE:${etatActuel}:${action.type}`,
    );
  }

  return {
    etatPrecedent: etatActuel,
    nouvelEtat,
    action: action.type,
    acteurId: action.acteurId,
  };
}

/** Seul TEST peut être remis à zéro ; la production est irréversiblement verrouillée. */
export function autoriserReinitialisationTest(etat: EtatCycleEnvironnement): boolean {
  return etat === "TEST_ACTIVE";
}

/** Une opération doit conserver son environnement d'origine, indépendamment de l'état global. */
export function verifierCoherenceEnvironnementOperation(
  environnementOperation: "TEST" | "PRODUCTION",
  environnementRoutage: "TEST" | "PRODUCTION",
): boolean {
  return environnementOperation === environnementRoutage;
}
