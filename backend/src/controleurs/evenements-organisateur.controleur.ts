import { randomUUID } from "node:crypto";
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

const paysAutorises = ["SN", "CI", "GN", "ML", "BJ", "TG", "NG", "GH", "BF", "NE"] as const;

const tarifSchema = z.object({
  name: z.string().trim().min(1).max(80),
  price: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  quantity: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  salesStart: z.string().regex(/^\\d{4}-\\d{2}-\\d{2}T([01]\\d|2[0-3]):[0-5]\\d$/).nullable().optional(),
  salesEnd: z.string().regex(/^\\d{4}-\\d{2}-\\d{2}T([01]\\d|2[0-3]):[0-5]\\d$/).nullable().optional(),
});

const creationEvenementSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().min(1).max(20000),
  venue: z.string().trim().min(1).max(160),
  city: z.string().trim().min(1).max(100),
  countryCode: z.enum(paysAutorises),
  startsAt: z.string().regex(/^\\d{4}-\\d{2}-\\d{2}T([01]\\d|2[0-3]):[0-5]\\d$/),
  ticketTypes: z.array(tarifSchema).min(1).max(20),
}).strict();

function parserDateLocale(valeur: string): Date | null {
  const correspondance = /^(\\d{4})-(\\d{2})-(\\d{2})T([01]\\d|2[0-3]):([0-5]\\d)$/.exec(valeur);
  if (!correspondance) return null;
  const [, anneeTexte, moisTexte, jourTexte, heureTexte, minuteTexte] = correspondance;
  const annee = Number(anneeTexte);
  const mois = Number(moisTexte);
  const jour = Number(jourTexte);
  const heure = Number(heureTexte);
  const minute = Number(minuteTexte);
  if (annee < 1900 || mois < 1 || mois > 12 || jour < 1 || jour > 31) return null;

  const date = new Date(0);
  date.setFullYear(annee, mois - 1, jour);
  date.setHours(heure, minute, 0, 0);
  if (
    date.getFullYear() !== annee ||
    date.getMonth() !== mois - 1 ||
    date.getDate() !== jour ||
    date.getHours() !== heure ||
    date.getMinutes() !== minute
  ) return null;
  return date;
}

export async function creerEvenementOrganisateur(requete: Request, reponse: Response) {
  const session = utilisateurCourant(reponse);
  if (!session) return repondreErreur(reponse, "AUTHENTIFICATION_REQUISE", "Authentification requise.", 401);

  const validation = creationEvenementSchema.safeParse(requete.body);
  if (!validation.success) {
    return repondreErreur(reponse, "DONNEES_EVENEMENT_INVALIDES", "Vérifie les informations de l’événement et de ses tarifs.", 400);
  }

  const donnees = validation.data;
  const dateEvenement = parserDateLocale(donnees.startsAt);
  if (!dateEvenement) {
    return repondreErreur(reponse, "DATE_EVENEMENT_INVALIDE", "La date de l’événement est invalide.", 400);
  }

  const tarifs = donnees.ticketTypes.map((tarif) => ({
    name: tarif.name,
    price: tarif.price,
    quantity: tarif.quantity,
    salesStart: tarif.salesStart ? parserDateLocale(tarif.salesStart) : null,
    salesEnd: tarif.salesEnd ? parserDateLocale(tarif.salesEnd) : null,
  }));

  for (const [index, tarif] of tarifs.entries()) {
    if (
      (donnees.ticketTypes[index].salesStart && !tarif.salesStart) ||
      (donnees.ticketTypes[index].salesEnd && !tarif.salesEnd) ||
      (tarif.salesStart && tarif.salesStart > dateEvenement) ||
      (tarif.salesEnd && tarif.salesEnd > dateEvenement) ||
      (tarif.salesStart && tarif.salesEnd && tarif.salesStart >= tarif.salesEnd)
    ) {
      return repondreErreur(reponse, "PERIODE_VENTE_INVALIDE", `La période de vente du tarif ${index + 1} est invalide.`, 400);
    }
  }

  const slugBase = donnees.title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\\u0300-\\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const slug = `${slugBase || "evenement"}-${randomUUID().slice(0, 8)}`;

  const evenement = await prisma.event.create({
    data: {
      organizerId: session.user.id,
      title: donnees.title,
      slug,
      description: donnees.description,
      venue: donnees.venue,
      city: donnees.city,
      countryCode: donnees.countryCode,
      currency: "XOF",
      startsAt: dateEvenement,
      status: "PENDING_REVIEW",
      ticketTypes: { create: tarifs },
    },
    select: selectionGestion,
  });

  return repondreSucces(reponse, {
    message: "Événement enregistré et soumis à validation.",
    evenement,
  }, 201);
}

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
