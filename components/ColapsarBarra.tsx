"use client";

import { useEffect, useSyncExternalStore } from "react";
import { PanelLeftCloseIcon, PanelLeftOpenIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** Barra lateral angosta (solo íconos). La lee el script de app/layout.tsx antes de pintar. */
const CLAVE_BARRA = "coti:barra-lateral";
const html = () => document.documentElement;

function suscribir(avisar: () => void) {
  const observador = new MutationObserver(avisar);
  observador.observe(html(), { attributes: true, attributeFilter: ["data-sidebar"] });
  return () => observador.disconnect();
}

function alternar() {
  const angosta = html().dataset.sidebar !== "rail";
  if (angosta) html().dataset.sidebar = "rail";
  else delete html().dataset.sidebar;
  try {
    if (angosta) localStorage.setItem(CLAVE_BARRA, "rail");
    else localStorage.removeItem(CLAVE_BARRA);
  } catch {
    // Sin almacenamiento (modo privado estricto): solo dura esta visita.
  }
}

/** Si la barra lateral está angosta. En el servidor y al hidratar, ancha (lo de antes de pintar lo pone el CSS). */
export function useBarraAngosta() {
  return useSyncExternalStore(suscribir, () => html().dataset.sidebar === "rail", () => false);
}

/** Escribiendo en un campo, "[" es texto, no el atajo. */
function escribiendo(objetivo: EventTarget | null) {
  return objetivo instanceof HTMLElement && (objetivo.isContentEditable || !!objetivo.closest("input, textarea, select"));
}

/**
 * Contrae la barra lateral de escritorio a solo íconos, o la expande. Atajo: "[" (como en Linear).
 * El estado vive en `<html data-sidebar="rail">` y el CSS hace el resto, así que no hay salto al cargar.
 */
export default function ColapsarBarra() {
  const angosta = useBarraAngosta();

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      // En teclados en español "[" se escribe con AltGr, que Windows reporta como Ctrl + Alt.
      const conTeclas = (e.ctrlKey || e.metaKey || e.altKey) && !e.getModifierState("AltGraph");
      if (e.key !== "[" || e.repeat || conTeclas || e.defaultPrevented || escribiendo(e.target)) return;
      // Más angosto que `xl` no hay barra lateral.
      if (!window.matchMedia("(width >= 80rem)").matches) return;
      e.preventDefault();
      alternar();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, []);

  const texto = angosta ? "Expandir la barra" : "Contraer la barra";
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost-muted"
          size="icon-sm"
          onClick={alternar}
          aria-label={texto}
          aria-keyshortcuts="["
          className="hit-44 ml-auto shrink-0"
        >
          {angosta ? <PanelLeftOpenIcon /> : <PanelLeftCloseIcon />}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="right">
        {texto}
        <kbd className="rounded-sm bg-background/20 px-1.5 font-mono">[</kbd>
      </TooltipContent>
    </Tooltip>
  );
}
