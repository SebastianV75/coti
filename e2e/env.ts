import path from "node:path";

// E2E_PORT permite correr dos suites a la vez en la misma máquina (p. ej. varios worktrees).
export const PORT = Number(process.env.E2E_PORT) || 3202;
export const BASE_URL = `http://localhost:${PORT}`;

/** Receptor de correo de la suite (e2e/mail-server.mjs): SMTP para la app y HTTP para leer los códigos. */
export const SMTP_PORT = PORT + 1000;
export const MAIL_URL = `http://localhost:${PORT + 1001}`;

/**
 * Base propia de la suite: cada corrida la borra. No es la de desarrollo, y crear-base.mjs
 * se niega a tocar una cuyo nombre no termine en `_e2e`.
 */
export const DATABASE_URL = process.env.E2E_DATABASE_URL || `postgres://coti:coti@127.0.0.1:5433/coti_${PORT}_e2e`;

/** Sesión del dueño, que se guarda al empezar y usan todas las pruebas. */
export const SESSION = path.join(__dirname, "..", "test-results", ".sesion", "dueno.json");
export const OWNER_EMAIL = "dueno@ejemplo.mx";
