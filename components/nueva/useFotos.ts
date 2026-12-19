"use client";

import { useCallback, useState } from "react";
import { avisoFotos } from "@/components/nueva/aviso-fotos";
import { leerCaptura, type Foto } from "@/components/nueva/captura";
import { compressImages } from "@/lib/client/compress-image";

/** Las fotos del trabajo: se filtran, se reducen y se guardan hasta 6. */
export function useFotos() {
  const [{ photos, aviso }, setEstado] = useState<{ photos: Foto[]; aviso: string | null }>(() => ({
    photos: leerCaptura().photos,
    aviso: null,
  }));

  const agregar = useCallback(async (files: FileList | File[]) => {
    const todos = Array.from(files);
    setEstado((prev) => ({ ...prev, aviso: null }));
    // Se procesan todas: una que no abre no debe ocupar el lugar de una buena.
    const imagenes = todos.filter((f) => f.type.startsWith("image/"));
    const comprimidas = await compressImages(imagenes);
    const buenas = comprimidas.filter((f) => f !== null);
    const rechazadas = [
      ...todos.filter((f) => !f.type.startsWith("image/")),
      ...imagenes.filter((_, i) => !comprimidas[i]),
    ].map((f) => f.name);

    setEstado((prev) => {
      const libres = Math.max(0, 6 - prev.photos.length);
      return {
        photos: [...prev.photos, ...buenas.slice(0, libres).map((file) => ({ file, url: URL.createObjectURL(file) }))],
        aviso: avisoFotos(rechazadas, Math.max(0, buenas.length - libres)),
      };
    });
  }, []);

  return {
    photos,
    aviso,
    agregar,
    quitar: (url: string) => setEstado((prev) => ({ photos: prev.photos.filter((x) => x.url !== url), aviso: null })),
    vaciar: () => setEstado((prev) => ({ ...prev, photos: [] })),
    quitarAviso: () => setEstado((prev) => ({ ...prev, aviso: null })),
  };
}
