"use client";

import { useEffect, useState } from "react";
import { CheckIcon, CopyIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** Copies `text`. The text must also be on the page: without JavaScript or permission it is selected by hand. */
export default function CopyButton({
  text,
  label,
  done,
  hint,
  withText = false,
}: {
  text: string;
  /** Accessible name: "Copiar CLABE". */
  label: string;
  /** Notice once copied: "CLABE copiada". */
  done: string;
  /** What to do if the browser refuses. */
  hint: string;
  /** Says "Copiar" next to the icon where it fits: for the values that have to be copied to go on. */
  withText?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(t);
  }, [copied]);

  return (
    <Button
      type="button"
      variant="outline"
      size={withText ? "sm" : "icon"}
      aria-label={copied ? done : label}
      className={withText ? "h-11 shrink-0 max-[359px]:w-11 max-[359px]:px-0" : "size-11 shrink-0"}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          toast.success(done);
        } catch {
          toast.error("No se pudo copiar", { description: hint });
        }
      }}
    >
      <span
        key={copied ? "ok" : "copiar"}
        aria-hidden
        className="flex transition-[opacity,scale,filter] duration-200 ease-out starting:scale-50 starting:opacity-0 starting:blur-[2px]"
      >
        {copied ? <CheckIcon className="text-success" strokeWidth={2.5} /> : <CopyIcon />}
      </span>
      {withText && <span className="max-[359px]:hidden">Copiar</span>}
    </Button>
  );
}
