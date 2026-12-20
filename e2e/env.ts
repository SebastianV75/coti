import path from "node:path";

// E2E_PORT allows running two suites at once on the same machine (e.g. several worktrees).
export const PORT = Number(process.env.E2E_PORT) || 3202;
export const BASE_URL = `http://localhost:${PORT}`;

/** Mail receiver of the suite (e2e/mail-server.mjs): SMTP for the app and HTTP to read the codes. */
export const SMTP_PORT = PORT + 1000;
export const MAIL_URL = `http://localhost:${PORT + 1001}`;

/**
 * The suite's own database: each run deletes it. It is not the development one, and create-db.mjs
 * refuses to touch one whose name does not end in `_e2e`.
 */
export const DATABASE_URL = process.env.E2E_DATABASE_URL || `postgres://coti:coti@127.0.0.1:5433/coti_${PORT}_e2e`;

/** Owner's session, saved at the start and used by all tests. */
export const SESSION = path.join(__dirname, "..", "test-results", ".session", "owner.json");
export const OWNER_EMAIL = "dueno@ejemplo.mx";
