import { randomBytes } from "crypto";
import { promises as fs, readFileSync, statSync, type BigIntStats } from "fs";
import type { FileHandle } from "fs/promises";
import path from "path";

/**
 * Archivos JSON de `dataDir()` con el mismo trato que `quotes.json` (lib/db.ts):
 * escritura atómica (temporal + fsync + rename), huella por inodo/tamaño/mtime para
 * no releer si nada cambió, y un archivo dañado se aparta en vez de tirar la app.
 */

const stampOf = (st: BigIntStats) => `${st.ino}:${st.size}:${st.mtimeNs}`;

export async function statStamp(file: string): Promise<string | null> {
  try {
    return stampOf(await fs.stat(file, { bigint: true }));
  } catch {
    return null;
  }
}

export function statStampSync(file: string): string | null {
  try {
    return stampOf(statSync(file, { bigint: true }));
  } catch {
    return null;
  }
}

/** Guarda el archivo dañado junto al original (`*.corrupt-<fecha>.json`) para no perder nada. */
export async function quarantine(file: string, what: string): Promise<void> {
  const dest = file.replace(/\.json$/, "") + `.corrupt-${Date.now()}.json`;
  try {
    await fs.rename(file, dest);
    console.error(`[coti] ${what} dañado; copia guardada en ${dest}. Se recrea con los valores iniciales.`);
  } catch {
    /* si ni eso se puede, la siguiente escritura lo sobrescribe igual */
  }
}

/**
 * Lee y parsea el archivo. `undefined` si no existe, está vacío o no es JSON válido
 * (en ese caso lo aparta). Otros errores de lectura (permisos, disco) sí se lanzan.
 */
export async function readJsonFile(file: string, what: string): Promise<unknown | undefined> {
  let raw: string;
  try {
    raw = await fs.readFile(file, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw err;
  }
  if (raw.trim() === "") return undefined;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    await quarantine(file, what);
    return undefined;
  }
}

/** Versión síncrona para lecturas desde componentes del servidor. No aparta archivos dañados: los ignora. */
export function readJsonFileSync(file: string): unknown | undefined {
  try {
    const raw = readFileSync(file, "utf8");
    return raw.trim() ? (JSON.parse(raw) as unknown) : undefined;
  } catch {
    return undefined;
  }
}

/** Escritura atómica: archivo temporal único + fsync + rename. Un corte a medias nunca deja un JSON truncado. */
export async function writeJsonAtomic(file: string, data: unknown): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
  let handle: FileHandle | undefined;
  try {
    handle = await fs.open(tmp, "w");
    await handle.writeFile(JSON.stringify(data, null, 2), "utf8");
    await handle.sync();
    await handle.close();
    handle = undefined;
    await fs.rename(tmp, file);
  } catch (err) {
    await handle?.close().catch(() => undefined);
    await fs.rm(tmp, { force: true }).catch(() => undefined);
    throw err;
  }
}

/** Cola en proceso: las operaciones sobre un mismo archivo se serializan (sin carreras de leer-modificar-escribir). */
export function serialQueue() {
  let queue: Promise<unknown> = Promise.resolve();
  return function chain<T>(fn: () => Promise<T>): Promise<T> {
    const run = queue.then(fn, fn);
    queue = run.catch(() => undefined);
    return run;
  };
}
