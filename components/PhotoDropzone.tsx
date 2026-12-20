"use client";

import { useState } from "react";
import { CameraIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Look of the area, for another way to capture that goes next to it (dictating in "Mis precios"). */
export const dropTile =
  "group/drop flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-[1.5px] border-dashed border-input bg-muted px-4 py-4 text-center transition-[border-color,background-color,scale] duration-200 ease-out hover:border-foreground/60 active:scale-[0.99] sm:py-6";
export const dropTileIcon =
  "key mb-2 flex size-12 items-center justify-center rounded-xl bg-card text-primary-text transition-[scale,translate,box-shadow] duration-150 ease-out group-active/drop:key-down group-hover/drop:scale-105";

/** Area to take, choose or drop photos. Whoever uses it validates and saves the files. */
export default function PhotoDropzone({
  title,
  note,
  onFiles,
}: {
  title: string;
  note: string;
  onFiles: (files: FileList) => void;
}) {
  const [dragging, setDragging] = useState(false);
  return (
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
        dropTile,
        "focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-ring",
        dragging && "border-primary bg-primary-soft"
      )}
    >
      <input
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        onChange={(e) => {
          if (e.target.files) onFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <span className={cn(dropTileIcon, dragging && "scale-110")}>
        <CameraIcon aria-hidden className="size-5" />
      </span>
      <span className="type-body font-semibold text-foreground">
        {title}
      </span>
      <span className="type-caption text-muted-foreground">{note}</span>
    </label>
  );
}
