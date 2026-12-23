// Serves the production build like the Dockerfile: the standalone server, with its own copy of Next, and not
// `next start`. Run it from the root, after `pnpm build`; the port is in PORT.
import { cpSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const app = path.resolve(".next/standalone");
// What the Dockerfile copies next to the server, except local Whisper: the tests do not transcribe. Each build starts from an empty folder, so what is already
// there is of this build, and another server may be using it.
for (const dir of [".next/static", "public", "drizzle"]) cpSync(dir, path.join(app, dir), { recursive: true, force: false });

process.env.HOSTNAME = "0.0.0.0"; // as in docker-entrypoint.sh: some shells export the name of the machine
await import(pathToFileURL(path.join(app, "server.js")).href);
