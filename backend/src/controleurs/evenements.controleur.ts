import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../configuration/base-donnees.js";
import { repondreErreur, repondreSucces } from "../vues/reponse-json.js";

const schemaListe = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limite: z.coerce.number().int().min(1).max(50).default(20),
  recherche: z.string().trim().max(100).optional(),
  ville: z.string().trim().max(80).optional(),
  pays: z.string().trim().length(2).toUpperCase().optional(),
  aPartirDu: z.string().datetime({ offset: true }).optional(),
});

const selectionBillets = {
  id: true,
  name: true,
  price: true,
  quantity: true,
  sold: true,
  salesStart: true,
  salesEnd: true,
} as const;

const selectionEvenement = {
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
  ticketTypes: { select: selectionBillets, orderBy: { price: "asc" as const } },
} as const;

export async function listerEvenementsPublics(requete: Request, reponse: Response) {
  const validation = schemaListe.safeParse(requete.query);
  if (!validation.success) {
    return repondreErreur(reponse, "PARAMETRES_INVALIDES", "Les paramètres de recherche sont invalides.", 400);
  }

  const { page, limite, recherche, ville, pays, aPartirDu } = validation.data;
  const filtre = {
    status: "PUBLISHED" as const,
    ...(ville ? { city: { contains: ville, mode: "insensitive" as const } } : {}),
    ...(pays ? { countryCode: pays } : {}),
    ...(aPartirDu ? { startsAt: { gte: new Date(aPartirDu) } } : {}),
    ...(recherche ? {
      OR: [
        { title: { contains: recherche, mode: "insensitive" as const } },
        { description: { contains: recherche, mode: "insensitive" as const } },
        { venue: { contains: recherche, mode: "insensitive" as const } },
        { city: { contains: recherche, mode: "insensitive" as const } },
      ],
    } : {}),
  };

  const [evenements, total] = await prisma.$transaction([
    prisma.event.findMany({
      where: filtre,
      select: selectionEvenement,
      orderBy: [{ startsAt: "asc" }, { createdAt: "desc" }],
      skip: (page - 1) * limite,
      take: limite,
    }),
    prisma.event.count({ where: filtre }),
  ]);

  return repondreSucces(reponse, {
    evenements: evenements.map((evenement) => ({
      ...evenement,
      ticketTypes: evenement.ticketTypes.map((tarif) => ({
        ...tarif,
        quantiteDisponible: Math.max(0, tarif.quantity - tarif.sold),
        disponible: tarif.quantity > tarif.sold,
      })),
    })),
    pagination: {
      page,
      limite,
      total,
      pages: Math.ceil(total / limite),
    },
  });
}

export async function obtenirEvenementPublic(requete: Request, reponse: Response) {
  const slug = z.string().trim().min(1).max(180).safeParse(requete.params.slug);
  if (!slug.success) {
    return repondreErreur(reponse, "EVENEMENT_INTROUVABLE", "Cet événement n'existe pas.", 404);
  }

  const evenement = await prisma.event.findFirst({
    where: { slug: slug.data, status: "PUBLISHED" },
    select: selectionEvenement,
  });

  if (!evenement) {
    return repondreErreur(reponse, "EVENEMENT_INTROUVABLE", "Cet événement n'existe pas.", 404);
  }

  return repondreSucces(reponse, {
    ...evenement,
    ticketTypes: evenement.ticketTypes.map((tarif) => ({
      ...tarif,
      quantiteDisponible: Math.max(0, tarif.quantity - tarif.sold),
      disponible: tarif.quantity > tarif.sold,
    })),
  });
}
