"use client";

import { useEffect, useRef, useState } from "react";
import { TriangleAlertIcon } from "lucide-react";
import { EJEMPLO_MEDIOS } from "@/components/nueva/ejemplo";
import ConsolaAgente from "@/components/nueva/ConsolaAgente";
import CuponEjemplo from "@/components/nueva/CuponEjemplo";
import PasoFotos from "@/components/nueva/PasoFotos";
import PasoNota from "@/components/nueva/PasoNota";
import PasoVoz from "@/components/nueva/PasoVoz";
import { VACIA, guardarCaptura, leerCaptura } from "@/components/nueva/captura";
import { useFotos } from "@/components/nueva/useFotos";
import { useGenerar } from "@/components/nueva/useGenerar";
import { useNotaDeVoz } from "@/components/nueva/useNotaDeVoz";
import type { EjemploNueva } from "@/lib/plantillas";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ButtonFaces } from "@/components/ui/button-faces";
import { Spinner } from "@/components/ui/spinner";

// En celular la consola queda debajo del formulario: la traemos a la vista
// para que se vea el avance y, al final, el total con el botón para enviar.
const apilado = () => window.matchMedia("(max-width: 1023px)").matches;
const desplazar = (): ScrollBehavior =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";

/** `ejemplo`: un trabajo del oficio del negocio, para que la prueba salga con sus precios. */
export default function NuevaCotizacion({ ejemplo }: { ejemplo: EjemploNueva | null }) {
  const [note, setNote] = useState(() => leerCaptura().note);
  const [example, setExample] = useState(() => leerCaptura().example);
  const [loadingExample, setLoadingExample] = useState(false);

  const consoleRef = useRef<HTMLElement | null>(null);
  const generateRef = useRef<HTMLButtonElement | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);

  /** Deja a mano el botón de generar: lo enfoca y, en celular, lo trae a la vista si no se ve. */
  const enfocarGenerar = () =>
    requestAnimationFrame(() => {
      generateRef.current?.focus({ preventScroll: true });
      if (apilado()) generateRef.current?.scrollIntoView({ behavior: desplazar(), block: "nearest" });
    });

  const fotos = useFotos();
  const voz = useNotaDeVoz({
    onEmpezar: () => setExample(false),
    onGrabada: enfocarGenerar,
    onError: (mensaje) => setError(mensaje),
  });
  const { photos } = fotos;
  const { audio, audioUrl, seconds, recording } = voz;

  const generacion = useGenerar({
    photos,
    audio,
    note,
    firma: [photos.map((p) => p.url).join("|"), audioUrl ?? "", note.trim()].join("#"),
    onEmpezar() {
      // La consola se muestra en celular hasta que empieza: se baja a ella ya pintada.
      if (apilado())
        requestAnimationFrame(() => consoleRef.current?.scrollIntoView({ behavior: desplazar(), block: "start" }));
    },
  });
  const { phase, error, generada, generar, setError, limpiarError } = generacion;

  useEffect(() => {
    if (phase !== "done") return;
    // El ticket tiene que verse salir. En celular subimos hasta la ranura; en
    // escritorio volvemos arriba, porque la consola fija es más alta que la
    // pantalla y desde el botón de generar el ticket queda fuera de la vista.
    if (apilado()) resultRef.current?.scrollIntoView({ behavior: desplazar(), block: "start" });
    else window.scrollTo({ top: 0, behavior: desplazar() });
  }, [phase]);

  // El ejemplo usa la misma ruta que las fotos y la nota del usuario (compressImages,
  // el mismo audio, el mismo POST): solo cambia de dónde salen los archivos.
  const loadExample = async () => {
    if (!ejemplo) return;
    limpiarError();
    setLoadingExample(true);
    try {
      fotos.vaciar();
      if (ejemplo.conMedios) {
        const { foto, audio: medio } = EJEMPLO_MEDIOS;
        const [imagen, nota] = await Promise.all([fetch(foto.url), fetch(medio.url)]);
        if (!imagen.ok || !nota.ok) throw new Error("ejemplo no disponible");
        const photo = new File([await imagen.blob()], foto.nombre, { type: foto.tipo });
        const voice = new Blob([await nota.blob()], { type: "audio/webm" });
        await fotos.agregar([photo]);
        voz.cargar(voice, medio.segundos);
      } else {
        voz.borrar();
      }
      fotos.quitarAviso();
      setNote(ejemplo.nota);
      setExample(true);
      // Que se vea lo cargado y el botón de generar quede a mano (sobre todo en celular).
      enfocarGenerar();
    } catch {
      setError("No se pudo cargar el ejemplo. Revisa tu conexión y vuelve a tocar “Usar el ejemplo”.");
    } finally {
      setLoadingExample(false);
    }
  };

  const clearExample = () => {
    fotos.vaciar();
    voz.borrar();
    setNote("");
    setExample(false);
    fotos.quitarAviso();
    limpiarError();
  };

  const ready = photos.length > 0 || audio !== null || note.trim().length > 3;
  const busy = phase === "working";
  const yaGenerada = phase === "done" && generada;

  // Lo que ya se volvió cotización no se conserva: la próxima empieza en blanco.
  useEffect(() => {
    guardarCaptura(generada ? VACIA : { photos, audio, audioUrl, seconds, note, example });
  }, [generada, photos, audio, audioUrl, seconds, note, example]);

  // En celular, con algo cargado, "Generar" se queda pegado abajo mientras se llena el formulario.
  const barraFija = ready && !yaGenerada;

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[1fr_420px] lg:gap-6">
      <div className="flex flex-col gap-4">
        {ejemplo && (
          <CuponEjemplo
            example={example}
            cargando={loadingExample}
            ocupado={busy}
            grabando={recording}
            onUsar={() => void loadExample()}
            onQuitar={clearExample}
          />
        )}
        <PasoFotos
          photos={photos}
          aviso={fotos.aviso}
          onAgregar={(archivos) => void fotos.agregar(archivos)}
          onQuitar={fotos.quitar}
        />
        <PasoVoz voz={voz} example={example} ready={ready} />
        <PasoNota note={note} onNote={setNote} />

        {error && (
          <Alert variant="destructive" className="animate-rise">
            <TriangleAlertIcon />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <div
          className={cn(
            "flex flex-col gap-3 sm:flex-row sm:items-center",
            // Barra pegada abajo en celular; respeta la zona del gesto de inicio del iPhone.
            barraFija &&
              "max-sm:animate-rise max-sm:sticky max-sm:bottom-0 max-sm:z-20 max-sm:-mx-4 max-sm:gap-1.5 max-sm:border-t max-sm:bg-background/95 max-sm:px-4 max-sm:pt-3 max-sm:pb-[calc(0.75rem+env(safe-area-inset-bottom))] max-sm:shadow-[0_-6px_16px_-12px_rgb(0_0_0/0.25)] max-sm:backdrop-blur-sm"
          )}
        >
          <Button
            ref={generateRef}
            type="button"
            size="lg"
            // Con la cotización lista, el siguiente paso es el ticket: este baja a secundario.
            variant={phase === "done" ? "outline" : "default"}
            onClick={generar}
            disabled={!ready || busy || yaGenerada}
            aria-busy={busy}
            aria-describedby="generar-ayuda"
            className="w-full px-7 sm:w-auto"
          >
            <ButtonFaces
              active={busy ? "busy" : "idle"}
              faces={{
                idle: "Generar cotización",
                busy: (
                  <>
                    <Spinner />
                    Armando tu cotización…
                  </>
                ),
              }}
            />
          </Button>
          <p id="generar-ayuda" className={cn("type-body-sm text-muted-foreground", barraFija && "max-sm:type-caption max-sm:text-center")}>
            {busy
              ? "Tarda unos segundos. No cierres la pantalla."
              : yaGenerada
                ? "Ya está lista. Cambia las fotos o las notas para armar otra."
                : ready
                ? "Tarda unos segundos."
                : "Agrega una foto, una nota de voz o una nota escrita."}
          </p>
        </div>
      </div>

      <ConsolaAgente generacion={generacion} ref={consoleRef} ticketRef={resultRef} />
    </div>
  );
}
