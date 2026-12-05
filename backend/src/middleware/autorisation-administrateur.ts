import type { AdminPermissionCode } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import { prisma } from "../configuration/base-donnees.js";
import { environnement } from "../configuration/environnement.js";
import { repondreErreur } from "../vues/reponse-json.js";

type SessionAdministrateur = { user: { id: string; role?: string } };

function sessionAdministrateur(reponse: Response): SessionAdministrateur | null {
  return (reponse.locals.session as SessionAdministrateur | null | undefined) ?? null;
}

export function exigerPermissionAdministrateur(permission: AdminPermissionCode) {
  return async (_requete: Request, reponse: Response, suivant: NextFunction) => {
    try {
      const session = sessionAdministrateur(reponse);
      if (!session?.user || session.user.role !== "ADMIN") {
        return repondreErreur(reponse, "ACCES_ADMIN_REQUIS", "Accès réservé à l'administration.", 403);
      }

      const administrateur = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { isSuperAdmin: true },
      });
      if (!administrateur) {
        return repondreErreur(reponse, "ADMIN_INTROUVABLE", "Compte administrateur introuvable.", 403);
      }
      if (administrateur.isSuperAdmin) {
        reponse.locals.administrateurId = session.user.id;
        return suivant();
      }

      const attribution = await prisma.adminPermission.findUnique({
        where: {
          userId_permission: {
            userId: session.user.id,
            permission,
          },
        },
        select: { revokedAt: true },
      });
      if (!attribution || attribution.revokedAt) {
        return repondreErreur(reponse, "PERMISSION_ADMIN_INSUFFISANTE", "Permission administrative insuffisante.", 403);
      }

      reponse.locals.administrateurId = session.user.id;
      return suivant();
    } catch (erreur) {
      return suivant(erreur);
    }
  };
}

export function exigerSuperAdministrateur(
  _requete: Request,
  reponse: Response,
  suivant: NextFunction,
) {
  const session = sessionAdministrateur(reponse);
  if (!session?.user || session.user.role !== "ADMIN") {
    return repondreErreur(reponse, "ACCES_ADMIN_REQUIS", "Accès réservé à l'administration.", 403);
  }

  prisma.user.findUnique({
    where: { id: session.user.id },
    select: { isSuperAdmin: true },
  }).then((administrateur) => {
    if (!administrateur?.isSuperAdmin) {
      return repondreErreur(reponse, "SUPER_ADMIN_REQUIS", "Cette opération est réservée au SUPER ADMIN.", 403);
    }
    reponse.locals.administrateurId = session.user.id;
    suivant();
  }).catch(suivant);
}

/** Refuse les mutations provenant d'une origine autre que l'application configurée. */
export function exigerOrigineMutationAutorisee(
  requete: Request,
  reponse: Response,
  suivant: NextFunction,
) {
  if (["GET", "HEAD"].includes(requete.method)) return suivant();
  const origine = requete.get("origin");
  const origineApplication = new URL(environnement.BETTER_AUTH_URL).origin;
  if (origine && origine !== origineApplication) {
    return repondreErreur(reponse, "ORIGINE_NON_AUTORISEE", "Origine de requête non autorisée.", 403);
  }
  return suivant();
}
