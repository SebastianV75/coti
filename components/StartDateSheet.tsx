"use client";

import { useContext, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import BusyLabel from "@/components/BusyLabel";
import { CloseMoreSheet } from "@/components/quote-actions/Action";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { patchQuote } from "@/lib/client/api";
import { useRefresh } from "@/lib/client/refresh";
import { dayText } from "@/lib/format";
import { dayFromNow, daysToMonday, startProblem, startRange } from "@/lib/job-progress";
import type { Quote } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Sheet body for the start date, loaded on demand from `StartDate`: the usual days in one tap, or the phone's calendar. */
export default function StartDateSheet({
  open,
  onOpenChange,
  onCloseFocus,
  quote,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseFocus: () => void;
  quote: Pick<Quote, "id" | "startsOn">;
}) {
  const refresh = useRefresh();
  const closeParent = useContext(CloseMoreSheet);
  const closingParent = useRef(false);
  const uid = useId();
  const saved = quote.startsOn;
  const [day, setDay] = useState(saved ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "remove" | null>(null);
  const dayRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!open) return;
    closingParent.current = false;
    setDay(saved ?? "");
    setError(null);
  }, [open, saved]);

  // With bad signal the sheet can be closed while it saves: the result is then told in a notice.
  const isOpen = useRef(open);
  useEffect(() => {
    isOpen.current = open;
  }, [open]);

  const { min, max } = startRange();
  const quick = [
    { label: "Mañana", day: dayFromNow(1) },
    { label: "El lunes", day: dayFromNow(daysToMonday()) },
    { label: "En una semana", day: dayFromNow(7) },
  ];
  const valid = day !== "" && !startProblem(day);

  function choose(next: string) {
    setDay(next);
    setError(null);
  }

  async function save(startsOn: string | null) {
    setBusy(startsOn ? "save" : "remove");
    setError(null);
    const r = await patchQuote(quote.id, { startsOn }, "No se pudo guardar. Inténtalo otra vez.");
    setBusy(null);
    if (!r.ok) {
      const message = r.offline ? "Sin conexión. Revisa tu internet e inténtalo otra vez." : r.error;
      if (isOpen.current) setError(message);
      else toast.error("No se pudo guardar la fecha", { description: message });
      return;
    }
    toast.success(startsOn ? `Empieza el ${dayText(startsOn)}` : "Quitaste la fecha de inicio", {
      description: startsOn ? "Tu cliente ya la ve en su link." : undefined,
    });
    closingParent.current = Boolean(closeParent);
    onOpenChange(false);
    closeParent?.();
    refresh();
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const problem = startProblem(day);
    if (problem) {
      setError(problem);
      dayRef.current?.focus();
      return;
    }
    void save(day);
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        // Not on the date field: on some phones focusing it opens the calendar over the quick choices.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          titleRef.current?.focus();
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          if (!closingParent.current) onCloseFocus();
        }}
      >
        <SheetHeader>
          <SheetTitle ref={titleRef} tabIndex={-1} className="outline-none">
            Fecha de inicio
          </SheetTitle>
          <SheetDescription>Tu cliente la ve en su link.</SheetDescription>
        </SheetHeader>
        <form onSubmit={submit} noValidate aria-label="Fecha de inicio" className="flex flex-col gap-4">
          <div role="group" aria-label="Días más usados" className="flex flex-wrap gap-2">
            {quick.map((q) => (
              <Button
                key={q.label}
                type="button"
                variant="outline"
                aria-pressed={q.day === day}
                className={cn("h-12 flex-1 px-3", q.day === day && "border-primary bg-primary-soft text-primary-soft-foreground hover:bg-primary-soft")}
                onClick={() => choose(q.day)}
              >
                {q.label}
              </Button>
            ))}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${uid}-day`}>Otro día</Label>
            <Input
              id={`${uid}-day`}
              ref={dayRef}
              type="date"
              min={min}
              max={max}
              className="tnum"
              value={day}
              onChange={(e) => choose(e.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${uid}-error` : undefined}
            />
            {error && (
              <FieldError id={`${uid}-error`} role="alert">
                {error}
              </FieldError>
            )}
          </div>
          <p aria-live="polite" className="type-title min-h-7 text-foreground">
            {valid ? `Empieza el ${dayText(day)}` : ""}
          </p>
          <div className="flex gap-2 border-t pt-5">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {busy ? "Cerrar" : "Cancelar"}
            </Button>
            <Button type="submit" className="flex-1" disabled={busy !== null} aria-busy={busy === "save"}>
              <BusyLabel busy={busy === "save"}>Guardar</BusyLabel>
            </Button>
          </div>
          {saved && (
            <Button type="button" variant="destructive-ghost" className="h-11" disabled={busy !== null} aria-busy={busy === "remove"} onClick={() => void save(null)}>
              <BusyLabel busy={busy === "remove"}>Quitar fecha</BusyLabel>
            </Button>
          )}
        </form>
      </SheetContent>
    </Sheet>
  );
}
