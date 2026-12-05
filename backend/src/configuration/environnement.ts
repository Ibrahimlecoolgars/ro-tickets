import "dotenv/config";
import { z } from "zod";

const schemaEnvironnement = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  API_PREFIX: z.string().default("/api/v1"),
  FRONTEND_URL: z.string().url().default("http://localhost:3000"),
  BETTER_AUTH_URL: z.string().url().default("http://localhost:3000"),
  BETTER_AUTH_SECRET: z.string().min(32),
});

const resultat = schemaEnvironnement.safeParse(process.env);

if (!resultat.success) {
  throw new Error(
    `Configuration serveur invalide : ${resultat.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ")}`,
  );
}

export const environnement = resultat.data;
