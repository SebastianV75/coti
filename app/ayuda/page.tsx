import type { Metadata } from "next";
import Contenedor from "@/components/Contenedor";
import Enlace from "@/components/Enlace";
import TopBar from "@/components/TopBar";
import PageHeader from "@/components/PageHeader";
import PieDePagina from "@/components/PieDePagina";
import type { Tema } from "@/components/Temas";
import TemasPlegables from "@/components/TemasPlegables";
import { Button } from "@/components/ui/button";
import { configAvisos } from "@/lib/avisos-config";

export const metadata: Metadata = {
  title: "Ayuda",
  description: "Cómo hacer, mandar y dar seguimiento a una cotización con Coti.",
};
export const dynamic = "force-dynamic";

const enlace = "font-semibold text-foreground underline underline-offset-2";

const temas = (avisos: boolean): Tema[] => [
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
          Toca <b>Editar cotización</b>, en el ticket recién hecho o al abrirla. Puedes cambiar cantidades, quitar o
          agregar conceptos de tu lista y corregir los datos del cliente y del trabajo. Se puede mientras sea borrador o
          ya la hayas mandado; cuando el cliente la acepta, ya no cambia.
        </p>
        <p>
          Los precios se cambian en{" "}
          <Enlace href="/precios" className={enlace}>
            Mis precios
          </Enlace>{" "}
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
          <Enlace href="/negocio#cuenta" className={enlace}>
            Mi negocio
          </Enlace>
          . Cuando tu cliente acepta, su link le muestra a dónde depositar y un botón para mandarte el comprobante.
        </p>
        <p>
          El dinero llega directo a tu banco; Coti no lo cobra ni sabe si llegó. Cuando veas el depósito, abre la
          cotización y toca <b>Ya recibí el anticipo</b>.
        </p>
        <p>
          El porcentaje que pides siempre se pone en{" "}
          <Enlace href="/negocio#condiciones" className={enlace}>
            Mi negocio
          </Enlace>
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
        <b>Seguimiento de hoy</b> con un mensaje listo. Esos recordatorios se ven al abrir Coti.
        {avisos && (
          <>
            {" "}
            Cuando un cliente acepta desde su link, te puede llegar un aviso al celular: actívalo en{" "}
            <Enlace href="/negocio#avisos" className={enlace}>
              Mi negocio
            </Enlace>
            . En iPhone, primero agrega Coti a tu pantalla de inicio.
          </>
        )}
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
    id: "datos",
    titulo: "Tus datos y tu cuenta",
    contenido: (
      <p>
        Coti no guarda las fotos ni el audio. En el{" "}
        <Enlace href="/privacidad" className={enlace}>
          Aviso de privacidad
        </Enlace>{" "}
        dice qué sí guarda, con quién lo comparte y cómo pedir que se borre. Las reglas para usar Coti están en los{" "}
        <Enlace href="/terminos" className={enlace}>
          Términos de uso
        </Enlace>
        .
      </p>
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
        <dd>Corrígela con Editar cotización. Las cantidades que calculó dicen de dónde salieron.</dd>
        <dt>La cotización salió sin conceptos</dt>
        <dd>Agrega a Mis precios los trabajos que mencionas y vuelve a generarla.</dd>
      </dl>
    ),
  },
];

export default function AyudaPage() {
  return (
    <>
      {/* El botón azul es "Hacer una cotización", al final de la ayuda. */}
      <TopBar active="ayuda" cta="quiet" />
      <Contenedor as="main" id="contenido" className="flex flex-col gap-8 pb-24 pt-6 sm:pt-10 xl:gap-6 xl:pt-8">
        <PageHeader title="Ayuda" description="Cómo se usa Coti" />
        <TemasPlegables temas={temas(configAvisos() !== null)}>
          <div>
            <Button asChild size="lg">
              <Enlace href="/nueva">Hacer una cotización</Enlace>
            </Button>
          </div>
        </TemasPlegables>
      </Contenedor>
      <PieDePagina />
    </>
  );
}
