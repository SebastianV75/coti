"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { addLeftOut, NONE_LEFT_OUT, photoNotice, type LeftOut } from "@/components/new-quote/photo-notice";
import { currentWork, getPhotosLeftOut, leaveOutPhotos, photosLeftOutTold, readCapture, saveCapture, type Photo } from "@/components/new-quote/capture";
import { compressImages } from "@/lib/client/compress-image";

const MAX_PHOTOS = 6;
const withUrl = (file: File): Photo => ({ file, url: URL.createObjectURL(file) });
const revoke = (photos: Photo[]) => photos.forEach((p) => URL.revokeObjectURL(p.url));

type Reduced = { good: File[]; rejected: string[] };
/** Where the photos go when the screen they were added on is gone but the person already came back to it. */
let openForm: ((reduced: Reduced) => void) | null = null;

/** How many times photos were added and are still being reduced, also from a screen that was left: a quote waits for them. */
let reducing = 0;
const watchers = new Set<() => void>();
const count = (change: number) => {
  reducing += change;
  watchers.forEach((notify) => notify());
};
const watchReducing = (notify: () => void) => {
  watchers.add(notify);
  return () => void watchers.delete(notify);
};

/** The job's photos: they are filtered, reduced and saved up to 6. */
export function usePhotos(business: string) {
  const [{ photos, leftOut }, setStatus] = useState<{ photos: Photo[]; leftOut: LeftOut }>(() => ({
    photos: readCapture(business).photos,
    leftOut: getPhotosLeftOut(),
  }));
  // From here on this screen says it.
  useEffect(photosLeftOutTold, []);

  const adding = useSyncExternalStore(watchReducing, () => reducing, () => 0);

  // On leaving, the previews of what is not kept (it already became a quote) are released.
  const shown = useRef(photos);
  useEffect(() => {
    shown.current = photos;
  }, [photos]);

  const put = useCallback(({ good, rejected }: Reduced) => {
    setStatus((prev) => {
      const free = Math.max(0, MAX_PHOTOS - prev.photos.length);
      return {
        photos: [...prev.photos, ...good.slice(0, free).map(withUrl)],
        leftOut: addLeftOut(prev.leftOut, { rejected, extras: Math.max(0, good.length - free) }),
      };
    });
  }, []);

  useEffect(() => {
    openForm = put;
    return () => {
      if (openForm === put) openForm = null;
      const kept = readCapture(business).photos;
      revoke(shown.current.filter((p) => !kept.includes(p)));
    };
  }, [business, put]);

  /** `own`: false for the example's photo, which is not kept if the screen is left while it loads. */
  const add = useCallback(async (files: FileList | File[], own = true) => {
    const everything = Array.from(files);
    setStatus((prev) => ({ ...prev, leftOut: NONE_LEFT_OUT }));
    // All are processed: one that does not open must not take the place of a good one.
    const images = everything.filter((f) => f.type.startsWith("image/"));
    count(1);
    const work = currentWork();
    const compressed = await compressImages(images).finally(() => count(-1));
    const good = compressed.filter((f) => f !== null);
    const rejected = [
      ...everything.filter((f) => !f.type.startsWith("image/")),
      ...images.filter((_, i) => !compressed[i]),
    ].map((f) => f.name);
    // That work was deleted or replaced meanwhile, or another account came in.
    if (work !== currentWork()) return;
    if (openForm !== put && !own) return;
    // The screen was left while they were being reduced: they are kept with the rest, like a voice note.
    if (!openForm) {
      const saved = readCapture(business).photos;
      const fit = good.slice(0, Math.max(0, MAX_PHOTOS - saved.length)).map(withUrl);
      if (fit.length > 0) void saveCapture({ photos: [...saved, ...fit] });
      leaveOutPhotos({ rejected, extras: good.length - fit.length });
      return;
    }
    openForm({ good, rejected });
  }, [business, put]);

  return {
    photos,
    notice: photoNotice(leftOut.rejected, leftOut.extras),
    adding,
    add,
    /** Photos already reduced, from a saved draft: they go before whatever was added meanwhile. */
    restore: (files: File[]) => {
      const saved = files.map(withUrl);
      setStatus((prev) => {
        const all = [...saved, ...prev.photos];
        const extras = Math.max(0, all.length - MAX_PHOTOS);
        return { photos: all.slice(0, MAX_PHOTOS), leftOut: addLeftOut(prev.leftOut, { rejected: [], extras }) };
      });
    },
    remove: (url: string) => {
      URL.revokeObjectURL(url);
      setStatus((prev) => ({ photos: prev.photos.filter((x) => x.url !== url), leftOut: NONE_LEFT_OUT }));
    },
    /** Takes out only these: what was added after handing them over stays. */
    removeFiles: (files: File[]) => {
      revoke(shown.current.filter((p) => files.includes(p.file)));
      setStatus((prev) => ({ ...prev, photos: prev.photos.filter((p) => !files.includes(p.file)) }));
    },
    clear: () => {
      revoke(photos);
      setStatus((prev) => ({ ...prev, photos: [] }));
    },
    removeNotice: () => setStatus((prev) => ({ ...prev, leftOut: NONE_LEFT_OUT })),
  };
}
