import { describe, expect, it } from "vitest";
import { datosEnVolumen, enRailway, puntosDeMontaje, type VolumenDeps } from "@/lib/volumen";

/** mountinfo de un contenedor típico: raíz overlay, /proc, /dev y los archivos de red. */
const BASE_MOUNTINFO = [
  "512 400 0:52 / / rw,relatime master:1 - overlay overlay rw",
  "513 512 0:55 / /proc rw,nosuid,nodev,noexec,relatime - proc proc rw",
  "514 512 0:56 / /dev rw,nosuid - tmpfs tmpfs rw",
  "515 512 259:1 /docker/hosts /etc/hosts rw,relatime - ext4 /dev/nvme0n1p1 rw",
].join("\n");

function deps(over: Partial<VolumenDeps> & { devs?: Record<string, number>; info?: string } = {}): VolumenDeps {
  const devs = over.devs ?? { "/": 52, "/data": 52 };
  return {
    realpath: async (p) => p,
    statDev: async (p) => {
      if (!(p in devs)) throw new Error("ENOENT");
      return devs[p];
    },
    mountinfo: async () => over.info ?? BASE_MOUNTINFO,
    ...over,
  };
}

describe("enRailway", () => {
  it("se detecta por las variables que define Railway", () => {
    expect(enRailway({})).toBe(false);
    expect(enRailway({ RAILWAY_ENVIRONMENT: "production" })).toBe(true);
    expect(enRailway({ RAILWAY_ENVIRONMENT_NAME: "production" })).toBe(true);
    expect(enRailway({ RAILWAY_PROJECT_ID: "abc" })).toBe(true);
  });
});

describe("datosEnVolumen", () => {
  it("dispositivo distinto al de la raíz: hay volumen", async () => {
    expect(await datosEnVolumen("/data", deps({ devs: { "/": 52, "/data": 2049 } }))).toBe(true);
  });

  it("mismo dispositivo y sin montaje en mountinfo: no hay volumen", async () => {
    expect(await datosEnVolumen("/data", deps())).toBe(false);
  });

  it("mismo dispositivo pero montado (bind mount): hay volumen", async () => {
    const info = `${BASE_MOUNTINFO}\n600 512 259:1 /vol /data rw,relatime - ext4 /dev/nvme0n1p1 rw`;
    expect(await datosEnVolumen("/data", deps({ info }))).toBe(true);
  });

  it("una subcarpeta del volumen cuenta; una carpeta con nombre parecido no", async () => {
    const info = `${BASE_MOUNTINFO}\n600 512 259:1 /vol /data rw - ext4 /dev/x rw`;
    expect(await datosEnVolumen("/data/coti", deps({ devs: { "/": 52, "/data/coti": 52 }, info }))).toBe(true);
    expect(await datosEnVolumen("/database", deps({ devs: { "/": 52, "/database": 52 }, info }))).toBe(false);
  });

  it("lee rutas con espacios escapadas por el kernel", () => {
    expect(puntosDeMontaje("1 2 0:1 / /mis\\040datos rw - ext4 x rw")).toEqual(["/mis datos"]);
  });

  it("sigue el enlace simbólico de la carpeta", async () => {
    const d = deps({ realpath: async () => "/mnt/vol", devs: { "/": 52, "/mnt/vol": 9 } });
    expect(await datosEnVolumen("/data", d)).toBe(true);
  });

  it("sin /proc: decide con stat; sin stat ni /proc no sabe (null)", async () => {
    const sinProc = deps({ mountinfo: async () => Promise.reject(new Error("ENOENT")) });
    expect(await datosEnVolumen("/data", sinProc)).toBe(false);
    const nada = deps({ devs: {}, mountinfo: async () => Promise.reject(new Error("ENOENT")) });
    expect(await datosEnVolumen("/data", nada)).toBeNull();
  });
});
