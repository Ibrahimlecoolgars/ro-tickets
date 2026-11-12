import { betterAuth } from "better-auth/minimal";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { prisma } from "@/lib/prisma";

const baseURL =
  process.env.BETTER_AUTH_URL ?? process.env.APP_URL ?? "http://localhost:3000";
const secret = process.env.BETTER_AUTH_SECRET;

if (!secret) {
  throw new Error("BETTER_AUTH_SECRET doit être configuré.");
}

export const auth = betterAuth({
  appName: "RO TICKETS",
  baseURL,
  secret,
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  trustedOrigins: [baseURL],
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
