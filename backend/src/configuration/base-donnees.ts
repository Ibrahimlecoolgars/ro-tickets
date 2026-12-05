import { PrismaClient } from "@prisma/client";

const prismaGlobal = globalThis as typeof globalThis & {
  clientPrismaRoTickets?: PrismaClient;
};

export const prisma =
  prismaGlobal.clientPrismaRoTickets ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  prismaGlobal.clientPrismaRoTickets = prisma;
}

export async function fermerConnexionBaseDeDonnees() {
  await prisma.$disconnect();
}
