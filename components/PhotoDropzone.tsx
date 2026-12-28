"use client";

import { useState } from "react";
import { CameraIcon, ImagesIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export const dropTileIcon =
  "key mb-1 flex size-11 items-center justify-center rounded-xl bg-card text-primary-text transition-[scale,translate,box-shadow] duration-150 ease-out group-active/drop:key-down";
/** Look of each tile, for another way to capture that goes next to them (dictating in "Mis precios"). */
export const dropTile =
  "group/drop flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-[1.5px] border-dashed border-input bg-muted text-center transition-[border-color,background-color,scale] duration-200 ease-out active:scale-[0.99] focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-ring";

/**
 * Area to take, choose or drop photos. Whoever uses it validates and saves the files. With a finger it is two buttons:
 * one opens the camera directly and the other the gallery, because the phone's own chooser adds a step (and on some
 * Androids it does not even offer the camera).
 */
export default function PhotoDropzone({
  title,
  note,
  accept = "image/*",
  uploadText = "Subir foto",
  compact = false,
  onFiles,
}: {
  title: string;
  note: string;
  /** What can be chosen from the files; the camera only gives photos. */
  accept?: string;
  /** Name of the gallery button with a finger. */
  uploadText?: string;
  /** One line each, like buttons: where photos help but are not the main thing. */
  compact?: boolean;
  onFiles: (files: FileList) => void;
}) {
  const [dragging, setDragging] = useState(false);
  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) onFiles(e.target.files);
    e.target.value = "";
  };
  const tile = cn(dropTile, compact && "min-h-12 flex-row flex-wrap gap-x-2 gap-y-1 border border-solid bg-card");
  const tileIcon = compact ? "text-muted-foreground" : dropTileIcon;
  return (
    <div className="grid gap-3 pointer-coarse:grid-cols-[repeat(auto-fit,minmax(min(7rem,100%),1fr))]">
      <label className={cn(tile, "hidden px-2 py-3 pointer-coarse:flex", compact && "py-2")}>
        <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={pick} />
        <span className={tileIcon}>
          <CameraIcon aria-hidden className="size-5" />
        </span>
        <span className="type-body font-semibold text-foreground">Tomar foto</span>
      </label>
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          onFiles(e.dataTransfer.files);
        }}
        className={cn(
          tile,
          compact ? "px-4 py-2 pointer-coarse:px-2" : "px-4 py-4 sm:py-7 pointer-coarse:px-2 pointer-coarse:py-3",
          dragging ? "border-primary bg-primary-soft" : "hover:border-foreground/60"
        )}
      >
        <input type="file" accept={accept} multiple className="sr-only" onChange={pick} />
        <span className={cn(tileIcon, dragging ? "scale-110" : "group-hover/drop:scale-105")}>
          <CameraIcon aria-hidden className="size-5 pointer-coarse:hidden" />
          <ImagesIcon aria-hidden className="hidden size-5 pointer-coarse:block" />
        </span>
        <span className="type-body font-semibold text-foreground pointer-coarse:hidden">{title}</span>
        <span className="type-caption text-muted-foreground pointer-coarse:hidden">{note}</span>
        <span className="type-body hidden font-semibold text-foreground pointer-coarse:inline">{uploadText}</span>
      </label>
    </div>
  );
}
