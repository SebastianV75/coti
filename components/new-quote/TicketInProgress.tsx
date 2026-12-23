"use client";

import { useEffect, useState } from "react";
import { CheckIcon, TriangleAlertIcon } from "lucide-react";
import type { Draft } from "@/components/new-quote/capture";
import { PrinterSlot } from "@/components/new-quote/PrintedTicket";
import type { Doing } from "@/components/new-quote/useGenerate";
import type { AgentStep } from "@/lib/types";
import { cn } from "@/lib/utils";

type State = "done" | "warn" | "now" | "later";

/**
 * The ticket while it is being put together. It only shows what the server has already said: what it heard, what
 * it is looking at and what is left. The amount stays blank until there is one.
 */
export default function TicketInProgress({ captured, doing, steps }: { captured: Draft; doing: Doing; steps: AgentStep[] }) {
  const thumbs = useThumbnails(captured.photos);
  const step = (id: string) => steps.find((s) => s.id === id);
  const state = (id: string): State => {
    const s = step(id);
    return s ? (s.status === "ok" ? "done" : "warn") : doing === id ? "now" : "later";
  };

  const listened = captured.audio ? step("listen") : undefined;
  // If the voice note could not be heard, its row says so and here goes what was written.
  const heard = listened?.status === "ok" && !listened.sample ? listened.detail : undefined;
  const note = captured.note.trim();
  const said = heard
    ? { title: "Lo que te oí decir", text: heard }
    : note
      ? { title: "Lo que escribiste", text: `"${note}"` }
      : listened?.sample
        ? { title: "Nota de ejemplo", text: listened.detail }
        : undefined;
  const n = captured.photos.length;
  const rows: { id: string; state: State; text: string }[] = [
    ...(captured.audio
      ? [{ id: "listen", state: state("listen"), text: listened?.label ?? (doing === "listen" ? "Escuchando tu nota de voz" : "Escuchar tu nota de voz") }]
      : []),
    {
      id: "look",
      state: state("look"),
      text:
        step("look")?.label ??
        [
          n ? `${doing === "look" ? "Viendo" : "Ver"} ${n === 1 ? "tu foto" : `tus ${n} fotos`} y ` : "",
          doing === "look" ? "sacando" : "sacar",
          " conceptos y medidas",
        ]
          .join("")
          .replace(/^s/, "S"),
    },
    { id: "prices", state: state("prices"), text: step("prices")?.label ?? "Buscar en tus precios" },
  ];

  return (
    <div className="px-3 pt-3">
      <PrinterSlot />
      <div className="animate-print -mt-1">
        <div className="edge-torn mx-2.5 bg-card px-4 pt-5 pb-7 text-foreground">
          {said && (
            <div className="mb-3 border-b-[1.5px] border-dashed border-cut pb-3">
              <p className="type-eyebrow text-muted-foreground">{said.title}</p>
              <p className="type-body-sm mt-1 line-clamp-4 break-words">{said.text}</p>
            </div>
          )}

          {thumbs.length > 0 && (
            <ul aria-hidden className="mb-3 flex gap-1.5">
              {thumbs.map((url) => (
                <li key={url} className="relative aspect-square min-w-0 max-w-16 flex-1 overflow-hidden rounded-md bg-muted">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt="" className="size-full object-cover" />
                  {state("look") === "now" && (
                    <span className="animate-scan absolute inset-0 border-b-2 border-primary bg-primary/25" />
                  )}
                </li>
              ))}
            </ul>
          )}

          <ol className="flex flex-col gap-2.5">
            {rows.map((r) => (
              <li
                key={r.id}
                aria-current={r.state === "now" ? "step" : undefined}
                className={cn("type-body-sm flex items-start gap-2.5", r.state === "later" ? "text-muted-foreground" : "font-medium")}
              >
                <Mark state={r.state} />
                <span className="min-w-0">{r.text}</span>
              </li>
            ))}
          </ol>

          <div className="mt-3 flex items-baseline gap-2 border-t-[1.5px] border-dashed border-cut pt-3 text-muted-foreground">
            <span className="type-body-sm">Total con IVA</span>
            <span aria-hidden className="leader" />
            <span className="type-body-sm">al final</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function Mark({ state }: { state: State }) {
  return (
    <span aria-hidden className="mt-0.5 flex size-5 shrink-0 items-center justify-center">
      {state === "done" ? (
        <span className="animate-pop flex size-5 items-center justify-center rounded-[4px] bg-success-soft text-success">
          <CheckIcon className="size-3.5" strokeWidth={3} />
        </span>
      ) : state === "warn" ? (
        <TriangleAlertIcon className="size-4 text-warning" />
      ) : (
        <span className={cn("size-2 rounded-[2px]", state === "now" ? "animate-pulse-dot bg-primary" : "bg-cut")} />
      )}
    </span>
  );
}

/** Its own addresses: the form may remove the photo while this is still on screen. */
function useThumbnails(files: File[]): string[] {
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => {
    const created = files.map((f) => URL.createObjectURL(f));
    setUrls(created);
    return () => created.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);
  return urls;
}
