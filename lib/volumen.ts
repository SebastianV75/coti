import { promises as fs } from "fs";
import path from "path";

/**
 * ¿La carpeta de datos vive en un volumen? En Railway, sin volumen montado la app escribe
 * en el disco del contenedor y todo se pierde en el siguiente deploy, aunque escribir
 * funcione. El healthcheck lo usa para avisar.
 */

export type Env = Record<string, string | undefined>;

/** true si corre en Railway (Railway define estas variables en cada servicio). */
export function enRailway(env: Env = process.env): boolean {
  return Boolean(env.RAILWAY_ENVIRONMENT || env.RAILWAY_ENVIRONMENT_NAME || env.RAILWAY_PROJECT_ID);
}

export type VolumenDeps = {
  realpath: (p: string) => Promise<string>;
  statDev: (p: string) => Promise<number | bigint>;
  /** Contenido de /proc/self/mountinfo. */
  mountinfo: () => Promise<string>;
};

const depsReales: VolumenDeps = {
  realpath: (p) => fs.realpath(p),
  statDev: async (p) => (await fs.stat(p)).dev,
  mountinfo: () => fs.readFile("/proc/self/mountinfo", "utf8"),
};

/** "\040" → " ": así escribe el kernel los espacios y otros caracteres en mountinfo. */
function unescape(s: string): string {
  return s.replace(/\\([0-7]{3})/g, (_, oct: string) => String.fromCharCode(parseInt(oct, 8)));
}

/** Puntos de montaje listados en mountinfo (quinto campo de cada línea). */
export function puntosDeMontaje(mountinfo: string): string[] {
  return mountinfo
    .split("\n")
    .map((line) => line.split(" ")[4])
    .filter((mp): mp is string => typeof mp === "string" && mp.startsWith("/"))
    .map(unescape);
}

const dentroDe = (dir: string, mp: string) => mp !== "/" && (dir === mp || dir.startsWith(mp.endsWith("/") ? mp : `${mp}/`));

/**
 * true si `dir` (o una carpeta que la contiene) es un montaje distinto de la raíz; false si
 * está en el mismo disco que "/"; null si no se puede saber (y entonces no se avisa).
 *
 * 1. Dispositivo distinto al de "/" (`stat().dev`): es otro sistema de archivos.
 * 2. Mismo dispositivo: puede ser un bind mount; se busca en /proc/self/mountinfo.
 */
export async function datosEnVolumen(dir: string, deps: VolumenDeps = depsReales): Promise<boolean | null> {
  const real = await deps.realpath(dir).catch(() => path.resolve(dir));

  let mismoDisco: boolean | null = null;
  try {
    const [devDir, devRaiz] = await Promise.all([deps.statDev(real), deps.statDev("/")]);
    if (devDir !== devRaiz) return true;
    mismoDisco = true;
  } catch {
    // Sin stat: se intenta con mountinfo.
  }

  try {
    const montajes = puntosDeMontaje(await deps.mountinfo());
    if (montajes.length === 0) return mismoDisco ? false : null;
    return montajes.some((mp) => dentroDe(real, mp));
  } catch {
    return mismoDisco ? false : null;
  }
}
