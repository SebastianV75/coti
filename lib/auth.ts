import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { emailOTP } from "better-auth/plugins/email-otp";
import { publicUrl } from "./business";
import { getDb, type Db } from "./db/cliente";
import { account, session, user, verification } from "./db/esquema";

/**
 * Cuentas con Better Auth: código de un solo uso por correo, sin contraseñas.
 *
 * Su API HTTP no se publica: las únicas puertas son app/api/acceso/*, que llaman a
 * `auth.api` desde el servidor. Así el envío del correo puede reportar sus fallas (Better
 * Auth las esconde) y no quedan expuestos endpoints que Coti no usa.
 */

export const CODE_MINUTES = 10;
export const CODE_DIGITS = 6;
const SESSION_DAYS = 60;

function secret(): string {
  const s = process.env.BETTER_AUTH_SECRET?.trim();
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === "production") {
    throw new Error("Falta BETTER_AUTH_SECRET (32 caracteres o más). Genera uno con: openssl rand -base64 32");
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
      // La sesión dura 60 días desde que se entró; leerla nunca escribe en la base.
      disableSessionRefresh: true,
    },
    advanced: {
      // Las cookies seguras dependen de que el sitio se abra por https.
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
          throw new Error("El código se manda desde /api/acceso/codigo");
        },
      }),
    ],
  });
}

type Auth = ReturnType<typeof create>;
let current: { db: Db; auth: Auth } | null = null;

/** Se crea al usarse (el build no tiene base ni secreto) y otra vez si cambia la base (pruebas). */
export function getAuth(): Auth {
  const db = getDb();
  if (current?.db !== db) current = { db, auth: create(db) };
  return current.auth;
}
