import type { Metadata } from "next";
import Link from "next/link";
import TopBar from "@/components/TopBar";
import PageHeader from "@/components/PageHeader";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Ayuda",
  description: "Cómo hacer, mandar y dar seguimiento a una cotización con Coti.",
};
export const dynamic = "force-dynamic";

const enlace = "font-semibold text-foreground underline underline-offset-2";

const TEMAS: { id: string; titulo: string; contenido: React.ReactNode }[] = [
  {
    id: "cotizar",
    titulo: "Hacer una cotización",
    contenido: (
      <>
        <ol>
          <li>
            Toca <b>Nueva cotización</b> y sube fotos del trabajo, hasta 6.
          </li>
          <li>Graba una nota de voz o escribe los datos. Con una foto, una nota de voz o un texto es suficiente.</li>
          <li>
            Toca <b>Generar cotización</b> y revisa el resultado antes de mandarla.
          </li>
        </ol>
      </>
    ),
  },
  {
    id: "nota",
    titulo: "Qué decir en la nota de voz",
    contenido: (
      <>
        <ul>
          <li>
            <b>Para quién es:</b> nombre y celular del cliente.
          </li>
          <li>
            <b>Qué se hace:</b> con palabras parecidas a las de tu lista de precios.
          </li>
          <li>
            <b>Cuánto:</b> medidas o piezas. “Ocho por doce” o “tres contactos”.
          </li>
          <li>
            <b>Dónde y para cuándo.</b>
          </li>
        </ul>
        <p className="rounded-lg bg-muted px-4 py-3 text-foreground inset-shadow-well">
          “Es para Ricardo Ortega, su celular es 33 1234 5678. La azotea mide 8 por 12, tiene grietas y se filtra junto al
          tinaco. La quiere para la próxima semana.”
        </p>
      </>
    ),
  },
  {
    id: "corregir",
    titulo: "Corregir lo que salió mal",
    contenido: (
      <>
        <p>
          Abre la cotización. Ahí puedes cambiar cantidades, quitar conceptos o agregar otros de tu lista, mientras sea
          borrador o ya la hayas mandado. Cuando el cliente la acepta, las cantidades ya no cambian.
        </p>
        <p>
          Los precios se cambian en{" "}
          <Link href="/precios" className={enlace}>
            Mis precios
          </Link>{" "}
          y aplican a las cotizaciones nuevas.
        </p>
      </>
    ),
  },
  {
    id: "mandar",
    titulo: "Mandarla al cliente",
    contenido: (
      <>
        <p>
          <b>Enviar por WhatsApp</b> abre el chat con el mensaje escrito y un link. Tú lo revisas y lo mandas.
        </p>
        <p>
          Tu cliente abre el link sin crear cuenta: ve los conceptos y el total, baja el PDF y toca{" "}
          <b>Acepto la cotización</b>. No ve tus costos ni tu ganancia. Cualquiera que tenga el link la puede abrir.
        </p>
      </>
    ),
  },
  {
    id: "anticipo",
    titulo: "Cobrar el anticipo",
    contenido: (
      <>
        <p>
          Pon tu CLABE en{" "}
          <Link href="/negocio#cuenta" className={enlace}>
            Mi negocio
          </Link>
          . Cuando tu cliente acepta, su link le muestra a dónde depositar y un botón para mandarte el comprobante.
        </p>
        <p>
          El dinero llega directo a tu banco; Coti no lo cobra ni sabe si llegó. Cuando veas el depósito, abre la
          cotización y toca <b>Ya recibí el anticipo</b>.
        </p>
        <p>
          El porcentaje que pides siempre se pone en{" "}
          <Link href="/negocio#condiciones" className={enlace}>
            Mi negocio
          </Link>
          . Para un solo trabajo, abre la cotización y toca <b>Cambiar anticipo</b>: puede ser otro porcentaje o un monto
          fijo. Si ya la aceptaron, el anticipo no cambia.
        </p>
      </>
    ),
  },
  {
    id: "seguimiento",
    titulo: "Dar seguimiento",
    contenido: (
      <p>
        Si un cliente no contesta en 3 días, o aceptó y no ha dado el anticipo en 2, aparece en{" "}
        <b>Seguimiento de hoy</b> con un mensaje listo. Los avisos se ven al abrir Coti: todavía no te llegan al celular.
      </p>
    ),
  },
  {
    id: "precios",
    titulo: "Tus precios y tu ganancia",
    contenido: (
      <>
        <p>
          Coti solo cotiza con los conceptos de tu lista. Si el trabajo pide algo que no está, no inventa un precio: lo deja
          en <b>Por confirmar en la visita</b>.
        </p>
        <p>
          El costo de cada concepto es opcional. Si lo pones, cada cotización te muestra la ganancia estimada. Solo la ves
          tú.
        </p>
      </>
    ),
  },
  {
    id: "problemas",
    titulo: "Si algo no funciona",
    contenido: (
      <dl>
        <dt>No me llega el código para entrar</dt>
        <dd>Busca en Spam o Promociones y revisa que el correo esté bien escrito. Puedes pedir otro a los 30 segundos.</dd>
        <dt>No graba el micrófono</dt>
        <dd>Dale permiso al navegador para usarlo, o escribe la nota.</dd>
        <dt>Coti entendió mal una medida</dt>
        <dd>Corrígela en la cotización. Las cantidades que calculó dicen de dónde salieron.</dd>
        <dt>La cotización salió sin conceptos</dt>
        <dd>Agrega a Mis precios los trabajos que mencionas y vuelve a generarla.</dd>
      </dl>
    ),
  },
];

export default function AyudaPage() {
  return (
    <>
      <TopBar active="ayuda" />
      <main id="contenido" className="mx-auto flex max-w-[1120px] flex-col gap-8 px-4 pb-24 pt-6 sm:px-6 sm:pt-10">
        <PageHeader eyebrow="Ayuda" title="Cómo se usa Coti" />
        <div className="grid items-start gap-8 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-14">
          <nav aria-label="Temas" className="lg:sticky lg:top-24">
            <ul className="flex flex-col border-y-[1.5px] border-dashed border-cut py-2">
              {TEMAS.map((t) => (
                <li key={t.id}>
                  <a
                    href={`#${t.id}`}
                    className="type-body-sm flex min-h-11 items-center text-muted-foreground hover:text-foreground lg:min-h-9"
                  >
                    {t.titulo}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="flex max-w-[640px] flex-col gap-10">
            {TEMAS.map((t) => (
              <section key={t.id} id={t.id} aria-labelledby={`${t.id}-titulo`} className="flex scroll-mt-32 flex-col gap-3">
                <h2 id={`${t.id}-titulo`} className="type-title text-foreground">
                  {t.titulo}
                </h2>
                <div className="type-body flex flex-col gap-3 text-muted-foreground [&_b]:font-semibold [&_b]:text-foreground [&_dd]:mb-4 [&_dt]:font-semibold [&_dt]:text-foreground [&_li]:pl-1 [&_ol]:flex [&_ol]:list-decimal [&_ol]:flex-col [&_ol]:gap-2 [&_ol]:pl-5 [&_ul]:flex [&_ul]:list-disc [&_ul]:flex-col [&_ul]:gap-2 [&_ul]:pl-5">
                  {t.contenido}
                </div>
              </section>
            ))}
            <div>
              <Button asChild size="lg">
                <Link href="/nueva">Hacer una cotización</Link>
              </Button>
            </div>
          </div>
        </div>
      </main>
    </>
  );
}
