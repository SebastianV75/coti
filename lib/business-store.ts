import path from "path";
import { dataDir } from "./db";
import { readJsonFileSync, serialQueue, statStampSync, writeJsonAtomic } from "./json-file";
import { negocioInputSchema, type NegocioInput } from "./negocio-input";
import { assertBusinessEditable } from "./security/catalog-guard";

/**
 * Datos del negocio guardados desde la app en `negocio.json` (dataDir()). Solo existe si
 * alguien los guardó: sin archivo, lib/business.ts usa el entorno y los valores por defecto.
 */

export type SavedBusiness = Partial<NegocioInput>;

export function businessFile(): string {
  return path.join(dataDir(), "negocio.json");
}

let cache: { file: string; stamp: string; data: SavedBusiness } | null = null;

/**
 * Lectura síncrona: la usan componentes del servidor y el PDF a través de getBusiness().
 * Se relee solo si el archivo cambió. Un archivo dañado o con datos inválidos se ignora.
 */
export function readSavedBusiness(): SavedBusiness {
  const file = businessFile();
  const stamp = statStampSync(file);
  if (!stamp) {
    cache = null;
    return {};
  }
  if (cache && cache.file === file && cache.stamp === stamp) return cache.data;
  const parsed = negocioInputSchema.partial().safeParse(readJsonFileSync(file) ?? {});
  const data: SavedBusiness = parsed.success ? parsed.data : {};
  cache = { file, stamp, data };
  return data;
}

const chain = serialQueue();

/** Guarda los datos ya validados con `negocioInputSchema`. Con la protección de la demo activa lanza 403. */
export async function saveBusiness(input: NegocioInput): Promise<SavedBusiness> {
  assertBusinessEditable();
  return chain(async () => {
    await writeJsonAtomic(businessFile(), input);
    cache = null;
    return input;
  });
}
