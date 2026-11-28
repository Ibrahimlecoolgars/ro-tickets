
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeApiRole } from "@/lib/auth-guard";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { parseLocalDateTime, validateTicketSalesWindows } from "@/lib/events/schedule-validation.mjs";

export const runtime = "nodejs";

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

function matchesImageType(mimeType: string, data: Buffer): boolean {
  if (mimeType === "image/jpeg") {
    return data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return data.length >= 8 && data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  }
  if (mimeType === "image/webp") {
    return data.length >= 12 && data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP";
  }
  return false;
}

function getText(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export async function POST(request: Request) {
  const access = await authorizeApiRole(["ORGANIZER", "ADMIN"], request);
  if ("response" in access) return access.response;

  let savedImagePath: string | null = null;

  try {
    const formData = await request.formData();

    const title = getText(formData, "title");
    const city = getText(formData, "city");
    const venue = getText(formData, "venue");
    const country = getText(formData, "country");
    const date = getText(formData, "date");
    const description = getText(formData, "description");

    const price = Number(getText(formData, "price"));
    const quantity = Number(getText(formData, "quantity"));

    if (!title || !city || !venue || !date || !description) {
      return NextResponse.json(
        { error: "Certains champs obligatoires sont manquants." },
        { status: 400 }
      );
    }

    const eventDate = parseLocalDateTime(date);

    if (!eventDate) {
      return NextResponse.json(
        { error: "La date de l’événement est invalide." },
        { status: 400 }
      );
    }

    const rawTicketTypes = formData.get("ticketTypes");
    let ticketTypes: Array<{ name: string; price: number; quantity: number; salesStart: Date | null; salesEnd: Date | null }>;
    if (typeof rawTicketTypes === "string") {
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawTicketTypes);
      } catch {
        return NextResponse.json({ error: "La liste des tarifs est invalide." }, { status: 400 });
      }
      if (!Array.isArray(parsed) || parsed.length < 1 || parsed.length > 20) {
        return NextResponse.json({ error: "Un événement doit avoir entre 1 et 20 tarifs." }, { status: 400 });
      }
      ticketTypes = [];
      for (const item of parsed) {
        if (!item || typeof item !== "object") {
          return NextResponse.json({ error: "Un tarif est invalide." }, { status: 400 });
        }
        const tier = item as Record<string, unknown>;
        const name = typeof tier.name === "string" ? tier.name.trim() : "";
        const tierPrice = tier.price;
        const tierQuantity = tier.quantity;
        const start = tier.salesStart === null || tier.salesStart === "" ? null : parseLocalDateTime(tier.salesStart);
        const end = tier.salesEnd === null || tier.salesEnd === "" ? null : parseLocalDateTime(tier.salesEnd);
        if (
          !name || name.length > 80 ||
          typeof tierPrice !== "number" || !Number.isSafeInteger(tierPrice) || tierPrice < 0 ||
          typeof tierQuantity !== "number" || !Number.isSafeInteger(tierQuantity) || tierQuantity < 1 ||
          (tier.salesStart !== null && tier.salesStart !== "" && !start) ||
          (tier.salesEnd !== null && tier.salesEnd !== "" && !end) ||
          (start && end && start >= end)
        ) {
          return NextResponse.json({ error: "Vérifie le nom, le prix, la quantité et les dates de vente de chaque tarif." }, { status: 400 });
        }
        ticketTypes.push({ name, price: tierPrice, quantity: tierQuantity, salesStart: start, salesEnd: end });
      }
    } else {
      if (!Number.isSafeInteger(price) || price < 0 || !Number.isSafeInteger(quantity) || quantity < 1) {
        return NextResponse.json({ error: "Le prix ou la quantité est invalide." }, { status: 400 });
      }
      ticketTypes = [{ name: "Billet standard", price, quantity, salesStart: null, salesEnd: null }];
    }

    const scheduleValidation = validateTicketSalesWindows(eventDate, ticketTypes);
    if (!scheduleValidation.valid) {
      return NextResponse.json({ error: scheduleValidation.error }, { status: 400 });
    }

    const countryCodes: Record<string, string> = {
      Sénégal: "SN",
      "Côte d’Ivoire": "CI",
      Guinée: "GN",
      Mali: "ML",
      Bénin: "BJ",
      Togo: "TG",
      Nigeria: "NG",
      Ghana: "GH",
      "Burkina Faso": "BF",
      Niger: "NE",
    };

    const countryCode = countryCodes[country];

    if (!countryCode) {
      return NextResponse.json(
        { error: "Pays non pris en charge." },
        { status: 400 }
      );
    }

    // Vérification de l'affiche envoyée.
    const uploadedFile = formData.get("coverImage");
    let coverImage: string | null = null;

    if (uploadedFile !== null && uploadedFile !== "") {
      if (!(uploadedFile instanceof File)) {
        return NextResponse.json(
          { error: "Le fichier envoyé est invalide." },
          { status: 400 }
        );
      }

      if (uploadedFile.size === 0) {
        return NextResponse.json(
          { error: "Le fichier image est vide." },
          { status: 400 }
        );
      }

      if (uploadedFile.size > MAX_IMAGE_SIZE) {
        return NextResponse.json(
          { error: "L'affiche ne doit pas dépasser 5 Mo." },
          { status: 400 }
        );
      }

      const extension = ALLOWED_IMAGE_TYPES[uploadedFile.type];

      if (!extension) {
        return NextResponse.json(
          { error: "Format refusé. Utilise JPG, PNG ou WebP." },
          { status: 400 }
        );
      }

      const imageBuffer = Buffer.from(await uploadedFile.arrayBuffer());
      if (!matchesImageType(uploadedFile.type, imageBuffer)) {
        return NextResponse.json(
          { error: "Le contenu de l’affiche ne correspond pas au format déclaré." },
          { status: 400 }
        );
      }

      const fileName = `${randomUUID()}${extension}`;
      const uploadDirectory = path.join(
        process.cwd(),
        "public",
        "uploads",
        "events"
      );

      await mkdir(uploadDirectory, { recursive: true });

      savedImagePath = path.join(uploadDirectory, fileName);

      await writeFile(savedImagePath, imageBuffer);

      coverImage = `/uploads/events/${fileName}`;
    }

    const slugBase = title
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

    const slug = `${slugBase || "evenement"}-${randomUUID().slice(0, 8)}`;

    const event = await prisma.event.create({
      data: {
        organizerId: access.user.id,
        title,
        slug,
        description,
        coverImage,
        venue,
        city,
        countryCode,
        currency: "XOF",
        startsAt: eventDate,
        status: "PENDING_REVIEW",
        ticketTypes: { create: ticketTypes },
      },
      include: {
        ticketTypes: true,
      },
    });

    return NextResponse.json(
      {
        message: "Événement enregistré et soumis à validation.",
        event,
      },
      { status: 201 }
    );
  } catch (error) {
    // Si la création en base échoue, on supprime l'image enregistrée.
    if (savedImagePath) {
      await unlink(savedImagePath).catch(() => undefined);
    }

    console.error("Erreur création événement :", error);

    return NextResponse.json(
      { error: "Impossible d'enregistrer l'événement." },
      { status: 500 }
    );
  }
}

