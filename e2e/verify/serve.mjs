// Serves the production build for scripts/verify.sh, with the same environment as the E2E suite.
// Usage: node e2e/verify/serve.mjs <port> <smtp port> <database url>
import { spawn } from "node:child_process";
import { serverEnv } from "../server-env.mjs";

const [port, smtpPort, databaseUrl] = process.argv.slice(2);
const env = { ...process.env, ...serverEnv({ port: Number(port), smtpPort: Number(smtpPort), databaseUrl }) };
spawn("node_modules/.bin/next", ["start", "-p", port], { env, stdio: "inherit" }).on("exit", (code) => process.exit(code ?? 1));
