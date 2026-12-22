"use client";

import { useId, useState } from "react";
import { Input } from "@/components/ui/input";
import { mxPhone } from "@/lib/format";
import type { PreviousClient } from "@/lib/previous-clients";
import { cn } from "@/lib/utils";

/**
 * A client field that offers the business's previous clients while typing. Typing something else is
 * always fine: nothing is chosen until one is tapped or picked with the arrows and Enter.
 * The list floats over the fields below, so opening or closing it never moves a button under the finger.
 */
export default function ClientCombobox({
  options,
  onPick,
  onValueChange,
  value,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "value" | "onChange" | "role" | "list"> & {
  value: string;
  onValueChange: (value: string) => void;
  /** What to offer for the current value (see `suggestClients`). */
  options: PreviousClient[];
  onPick: (client: PreviousClient) => void;
}) {
  const uid = useId();
  const [wanted, setWanted] = useState(false);
  const [active, setActive] = useState(-1);
  const open = wanted && options.length > 0;
  const listId = `${uid}-list`;
  const optionId = (i: number) => `${uid}-option-${i}`;

  function show(next: boolean) {
    setWanted(next);
    setActive(-1);
  }

  function pick(client: PreviousClient) {
    onPick(client);
    show(false);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (options.length === 0) return;
      e.preventDefault();
      if (!open) setWanted(true);
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (i === -1 ? (step === 1 ? 0 : options.length - 1) : (i + step + options.length) % options.length));
    } else if (e.key === "Enter" && open && options[active]) {
      e.preventDefault();
      pick(options[active]);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      show(false);
    }
  }

  return (
    <div className="relative">
      <Input
        {...props}
        value={value}
        onChange={(e) => {
          onValueChange(e.target.value);
          show(true);
        }}
        // Empty, it offers the latest ones right away; with something written it waits for a change.
        onFocus={() => value.trim() === "" && show(true)}
        onBlur={() => show(false)}
        onKeyDown={onKeyDown}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && active >= 0 ? optionId(active) : undefined}
      />
      <span role="status" className="sr-only">
        {open ? (options.length === 1 ? "1 cliente anterior" : `${options.length} clientes anteriores`) : ""}
      </span>
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Clientes anteriores"
          // Keeps the focus in the field: otherwise the list would close before the tap lands.
          onMouseDown={(e) => e.preventDefault()}
          className="animate-fade-in absolute inset-x-0 top-full z-30 mt-1.5 overflow-hidden rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-lg"
        >
          {options.map((c, i) => (
            <li
              key={`${c.phone}-${c.name}`}
              id={optionId(i)}
              role="option"
              aria-selected={i === active}
              onClick={() => pick(c)}
              onMouseMove={() => i !== active && setActive(i)}
              className={cn("flex min-h-12 cursor-pointer flex-col justify-center rounded-lg px-3 py-1.5", i === active && "bg-muted")}
            >
              <span className="type-body-sm truncate font-semibold">{c.name}</span>
              <span className="type-caption tnum truncate text-muted-foreground">
                {[c.phone && mxPhone(c.phone), c.address].filter(Boolean).join(" · ")}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
