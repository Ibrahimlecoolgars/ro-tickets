import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../configuration/base-donnees.js";
import { repondreErreur, repondreSucces } from "../vues/reponse-json.js";

type SessionUtilisateur = { user: { id: string; role?: string } };

function utilisateurCourant(reponse: Response): SessionUtilisateur | null {
  return (reponse.locals.session as SessionUtilisateur | null | undefined) ?? null;
}

const selectionGestion = {
  id: true,
  title: true,
  slug: true,
  description: true,
  coverImage: true,
  venue: true,
  city: true,
  countryCode: true,
  currency: true,
  startsAt: true,
  endsAt: true,
  status: true,
  submittedAt: true,
  reviewedAt: true,
  rejectionReason: true,
  createdAt: true,
  ticketTypes: {
    select: {
      id: true,
      name: true,
      price: true,
      quantity: true,
      sold: true,
      salesStart: true,
      salesEnd: true,
    },
    orderBy: { price: "asc" as const },
  },
  _count: { select: { agents: true, ambassadors: true } },
} as const;

export async function listerEvenementsOrganisateur(_requete: Request, reponse: Response) {
  const session = utilisateurCourant(reponse);
  if (!session) return repondreErreur(reponse, "AUTHENTIFICATION_REQUISE", "Authentification requise.", 401);

  const administrateur = session.user.role === "ADMIN";
  const evenements = await prisma.event.findMany({
    where: administrateur ? {} : { organizerId: session.user.id },
    select: selectionGestion,
    orderBy: [{ createdAt: "desc" }],
  });

  return repondreSucces(reponse, {
    evenements: evenements.map((evenement) => ({
      ...evenement,
      ticketTypes: evenement.ticketTypes.map((tarif) => ({
        ...tarif,
        quantiteDisponible: Math.max(0, tarif.quantity - tarif.sold),
      })),
    })),
  });
}

export async function obtenirEvenementOrganisateur(requete: Request, reponse: Response) {
  const session = utilisateurCourant(reponse);
  if (!session) return repondreErreur(reponse, "AUTHENTIFICATION_REQUISE", "Authentification requise.", 401);

  const identifiant = z.string().trim().min(1).max(128).safeParse(requete.params.eventId);
  if (!identifiant.success) {
    return repondreErreur(reponse, "EVENEMENT_INTROUVABLE", "Cet événement n'existe pas.", 404);
  }

  const administrateur = session.user.role === "ADMIN";
  const evenement = await prisma.event.findFirst({
    where: {
      id: identifiant.data,
      ...(administrateur ? {} : { organizerId: session.user.id }),
    },
    select: selectionGestion,
  });

  if (!evenement) {
    return repondreErreur(reponse, "EVENEMENT_INTROUVABLE", "Cet événement n'existe pas ou ne vous appartient pas.", 404);
  }

  return repondreSucces(reponse, {
    ...evenement,
    ticketTypes: evenement.ticketTypes.map((tarif) => ({
      ...tarif,
      quantiteDisponible: Math.max(0, tarif.quantity - tarif.sold),
    })),
  });
}
