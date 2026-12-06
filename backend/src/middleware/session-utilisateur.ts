import type { NextFunction, Request, Response } from "express";
import type { IncomingHttpHeaders } from "node:http";
import { authentification } from "../configuration/authentification.js";
import { repondreErreur } from "../vues/reponse-json.js";

function convertirEntetesEnHeaders(entetesEntrants: IncomingHttpHeaders): Headers {
  const entetes = new Headers();

  for (const [nom, valeur] of Object.entries(entetesEntrants)) {
    if (valeur === undefined) continue;

    if (Array.isArray(valeur)) {
      entetes.set(nom, nom.toLowerCase() === "cookie" ? valeur.join("; ") : valeur.join(", "));
    } else {
      entetes.set(nom, valeur);
    }
  }

  return entetes;
}

export async function lireSessionExpress(entetes: IncomingHttpHeaders) {
  return authentification.api.getSession({
    headers: convertirEntetesEnHeaders(entetes),
  });
}

export async function sessionOptionnelle(
  requete: Request,
  reponse: Response,
  suivant: NextFunction,
) {
  try {
    reponse.locals.session = await lireSessionExpress(requete.headers);
    suivant();
  } catch (erreur) {
    suivant(erreur);
  }
}

export function exigerAuthentification(
  _requete: Request,
  reponse: Response,
  suivant: NextFunction,
) {
  if (!reponse.locals.session) {
    return repondreErreur(reponse, "AUTHENTIFICATION_REQUISE", "Authentification requise.", 401);
  }
  suivant();
}

export function exigerRole(...rolesAutorises: string[]) {
  return (_requete: Request, reponse: Response, suivant: NextFunction) => {
    const session = reponse.locals.session as
      | { user?: { role?: string } }
      | null
      | undefined;

    if (!session?.user) {
      return repondreErreur(reponse, "AUTHENTIFICATION_REQUISE", "Authentification requise.", 401);
    }

    if (!session.user.role || !rolesAutorises.includes(session.user.role)) {
      return repondreErreur(reponse, "ACCES_REFUSE", "Accès refusé.", 403);
    }

    suivant();
  };
}
