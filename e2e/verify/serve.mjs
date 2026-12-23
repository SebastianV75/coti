// Serves the production build for scripts/verify.sh, with the same server and environment as the E2E suite.
// Usage: node e2e/verify/serve.mjs <port> <smtp port> <database url>
import { serverEnv } from "../server-env.mjs";

const [port, smtpPort, databaseUrl] = process.argv.slice(2);
Object.assign(process.env, serverEnv({ port: Number(port), smtpPort: Number(smtpPort), databaseUrl }));
await import("../serve.mjs");
