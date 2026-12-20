"use client";

import { useCallback, useState } from "react";
import { photoNotice } from "@/components/new-quote/photo-notice";
import { readCapture, type Photo } from "@/components/new-quote/capture";
import { compressImages } from "@/lib/client/compress-image";

/** The job's photos: they are filtered, reduced and saved up to 6. */
export function usePhotos() {
  const [{ photos, notice }, setStatus] = useState<{ photos: Photo[]; notice: string | null }>(() => ({
    photos: readCapture().photos,
    notice: null,
  }));

  const add = useCallback(async (files: FileList | File[]) => {
    const everything = Array.from(files);
    setStatus((prev) => ({ ...prev, notice: null }));
    // All are processed: one that does not open must not take the place of a good one.
    const images = everything.filter((f) => f.type.startsWith("image/"));
    const compressed = await compressImages(images);
    const good = compressed.filter((f) => f !== null);
    const rejected = [
      ...everything.filter((f) => !f.type.startsWith("image/")),
      ...images.filter((_, i) => !compressed[i]),
    ].map((f) => f.name);

    setStatus((prev) => {
      const free = Math.max(0, 6 - prev.photos.length);
      return {
        photos: [...prev.photos, ...good.slice(0, free).map((file) => ({ file, url: URL.createObjectURL(file) }))],
        notice: photoNotice(rejected, Math.max(0, good.length - free)),
      };
    });
  }, []);

  return {
    photos,
    notice,
    add,
    remove: (url: string) => setStatus((prev) => ({ photos: prev.photos.filter((x) => x.url !== url), notice: null })),
    clear: () => setStatus((prev) => ({ ...prev, photos: [] })),
    removeNotice: () => setStatus((prev) => ({ ...prev, notice: null })),
  };
}
