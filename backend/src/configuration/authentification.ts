import { betterAuth } from "better-auth/minimal";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { prisma } from "./base-donnees.js";
import { environnement } from "./environnement.js";

export const authentification = betterAuth({
  appName: "RO TICKETS",
  baseURL: environnement.BETTER_AUTH_URL,
  secret: environnement.BETTER_AUTH_SECRET,
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  trustedOrigins: [
    environnement.BETTER_AUTH_URL,
    environnement.FRONTEND_URL,
  ],
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    requireEmailVerification: false,
  },
  user: {
    fields: { name: "fullName" },
    additionalFields: {
      role: {
        type: "string",
        required: false,
        input: false,
        returned: true,
        defaultValue: "ORGANIZER",
      },
    },
  },
  rateLimit: {
    enabled: true,
    storage: "database",
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 3600, max: 5 },
    },
  },
});
