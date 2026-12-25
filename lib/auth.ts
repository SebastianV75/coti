import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { emailOTP } from "better-auth/plugins/email-otp";
import { CODE_MINUTES, SESSION_DAYS } from "../human/numeros";
import { publicUrl } from "./business";
import { getDb, type Db } from "./db/client";
import { account, session, user, verification } from "./db/schema";

/**
 * Accounts with Better Auth: one-time code by email, no passwords.
 *
 * Its HTTP API is not published: the only entry points are app/api/acceso/*, which call
 * `auth.api` from the server. This way the email sending can report its failures (Better
 * Auth hides them) and no endpoints that Coti does not use are exposed.
 */

export { CODE_MINUTES };
export const CODE_DIGITS = 6;

function secret(): string {
  const s = process.env.BETTER_AUTH_SECRET?.trim();
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === "production") {
    throw new Error("BETTER_AUTH_SECRET is missing (32 characters or more). Generate one with: openssl rand -base64 32");
  }
  return "solo-para-desarrollo-no-usar-en-produccion";
}

function create(db: Db) {
  const url = publicUrl();
  return betterAuth({
    appName: "Coti",
    secret: secret(),
    baseURL: url || "http://localhost:3000",
    database: drizzleAdapter(db, { provider: "pg", schema: { user, session, account, verification }, transaction: true }),
    session: {
      expiresIn: SESSION_DAYS * 86_400,
      // The session lasts 60 days from sign-in; reading it never writes to the database.
      disableSessionRefresh: true,
    },
    advanced: {
      // Secure cookies depend on the site being opened over https.
      useSecureCookies: url.startsWith("https://"),
      cookiePrefix: "coti",
    },
    telemetry: { enabled: false },
    plugins: [
      emailOTP({
        otpLength: CODE_DIGITS,
        expiresIn: CODE_MINUTES * 60,
        allowedAttempts: 3,
        storeOTP: "hashed",
        sendVerificationOTP: async () => {
          throw new Error("The code is sent from /api/acceso/codigo");
        },
      }),
    ],
  });
}

type Auth = ReturnType<typeof create>;
let current: { db: Db; auth: Auth } | null = null;

/** Created on use (the build has no database or secret) and again if the database changes (tests). */
export function getAuth(): Auth {
  const db = getDb();
  if (current?.db !== db) current = { db, auth: create(db) };
  return current.auth;
}
