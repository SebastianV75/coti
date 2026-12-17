"use client";

import { useCallback, useState } from "react";
import { compressImages } from "@/lib/client/compress-image";
import { leerCaptura } from "@/components/nueva/captura";

/** Las fotos del trabajo: se filtran, se reducen y se guardan hasta 6. */
export function useFotos() {
  const [photos, setPhotos] = useState(() => leerCaptura().photos);
  // Archivos que no eran imágenes: se avisa en vez de ignorarlos callados.
  const [aviso, setAviso] = useState<string | null>(null);

  const agregar = useCallback(async (files: FileList | File[]) => {
    const todos = Array.from(files);
    const list = todos.filter((f) => f.type.startsWith("image/"));
    const fuera = todos.length - list.length;
    setAviso(
      fuera === 0
        ? null
        : fuera === 1 && todos.length === 1
          ? `“${todos[0].name}” no es una foto. Sube una imagen JPG, PNG o HEIC.`
          : `${fuera} ${fuera === 1 ? "archivo no es foto y no se agregó" : "archivos no son fotos y no se agregaron"}. Sube imágenes JPG, PNG o HEIC.`
    );
    const compressed = await compressImages(list.slice(0, 6));
    setPhotos((prev) => {
      const next = [...prev];
      for (const file of compressed) {
        if (next.length >= 6) break;
        next.push({ file, url: URL.createObjectURL(file) });
      }
      return next;
    });
  }, []);

  return {
    photos,
    aviso,
    agregar,
    quitar: (url: string) => setPhotos((prev) => prev.filter((x) => x.url !== url)),
    vaciar: () => setPhotos([]),
    quitarAviso: () => setAviso(null),
  };
}
