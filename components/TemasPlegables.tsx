"use client";

import { useEffect, useState } from "react";
import { ChevronDownIcon } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { PROSA, type Tema } from "@/components/Temas";

/**
 * Temas de Ayuda como preguntas que se abren: en el celular se ve la lista completa en una
 * pantalla y se lee solo lo que hace falta. El primero llega abierto. `#id` abre su tema.
 */
export default function TemasPlegables({ temas, children }: { temas: Tema[]; children?: React.ReactNode }) {
  const [abiertos, setAbiertos] = useState<ReadonlySet<string>>(() => new Set(temas.slice(0, 1).map((t) => t.id)));

  // Un link a /ayuda#cobrar abre ese tema (al llegar o al tocar otro link en la misma página).
  useEffect(() => {
    const abrirDelAncla = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (id && temas.some((t) => t.id === id)) setAbiertos((prev) => new Set(prev).add(id));
    };
    abrirDelAncla();
    window.addEventListener("hashchange", abrirDelAncla);
    return () => window.removeEventListener("hashchange", abrirDelAncla);
  }, [temas]);

  const cambiar = (id: string, abierto: boolean) =>
    setAbiertos((prev) => {
      const sig = new Set(prev);
      if (abierto) sig.add(id);
      else sig.delete(id);
      return sig;
    });

  return (
    <div className="flex max-w-[720px] flex-col gap-8">
      <ul className="flex flex-col overflow-clip rounded-2xl bg-card shadow-md">
        {temas.map((t) => (
          <li key={t.id} id={t.id} className="scroll-mt-32 border-dashed border-cut not-first:border-t-[1.5px]">
            <Collapsible open={abiertos.has(t.id)} onOpenChange={(v) => cambiar(t.id, v)} className="group/tema">
              <h2 className="type-heading text-foreground">
                <CollapsibleTrigger className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors duration-150 ease-out hover:bg-muted/60 focus-visible:-outline-offset-3! sm:px-6">
                  {t.titulo}
                  <ChevronDownIcon
                    aria-hidden
                    className="size-5 shrink-0 text-muted-foreground transition-[rotate] duration-200 ease-out group-data-[state=open]/tema:rotate-180"
                  />
                </CollapsibleTrigger>
              </h2>
              <CollapsibleContent>
                <div className={`${PROSA} px-4 pb-5 sm:px-6`}>{t.contenido}</div>
              </CollapsibleContent>
            </Collapsible>
          </li>
        ))}
      </ul>
      {children}
    </div>
  );
}
