"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/**
 * A value that changes while the screen is open (the status when accepting; amounts use RollingAmount): the
 * new value rises into place, so it is noticeable what changed. On page open it is not animated.
 */
export default function ChangedValue({
  value,
  className,
  children,
}: {
  value: string | number;
  className?: string;
  children: React.ReactNode;
}) {
  const [seen, setSeen] = useState(value);
  const [changes, setChanges] = useState(0);
  if (value !== seen) {
    setSeen(value);
    setChanges(changes + 1);
  }
  return (
    <span key={changes} className={cn("inline-block max-w-full", changes > 0 && "animate-change", className)}>
      {children}
    </span>
  );
}
