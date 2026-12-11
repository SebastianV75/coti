import { promises as fs } from "node:fs";
import path from "node:path";
import { SEED } from "./seed";

/**
 * Deja `data/` limpio y con datos conocidos antes de cada corrida.
 * El webServer arranca antes que el globalSetup, pero la app lee el archivo
 * en cada petición, así que alcanza con que exista antes de la primera prueba.
 */
export default async function globalSetup() {
  const dir = path.join(process.cwd(), "data");
  await fs.rm(dir, { recursive: true, force: true });
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, "quotes.json"), JSON.stringify(SEED, null, 2), "utf8");
}
