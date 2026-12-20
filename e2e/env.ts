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

/** Email of the account that the current worker signs in with (each worker has its own account and business). */
export const ownerEmail = () => `dueno-w${process.env.TEST_WORKER_INDEX ?? "0"}@ejemplo.mx`;
