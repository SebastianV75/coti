import type { Metadata } from "next";
import Container from "@/components/Container";
import AppLink from "@/components/AppLink";
import TopBar from "@/components/TopBar";
import PageHeader from "@/components/PageHeader";
import Footer from "@/components/Footer";
import type { Topic } from "@/components/Topics";
import CollapsibleTopics from "@/components/CollapsibleTopics";
import { Button } from "@/components/ui/button";
import { notificationsConfig } from "@/lib/notifications-config";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  path: "/ayuda",
  title: "Ayuda: cómo hacer y mandar una cotización",
  description:
    "Cómo hacer una cotización con fotos y nota de voz, corregirla, mandarla por WhatsApp, cobrar el anticipo y el saldo, y darle seguimiento con Coti.",
});
export const dynamic = "force-dynamic";

const link = "font-semibold text-foreground underline underline-offset-2";

const topics = (notifications: boolean): Topic[] => [
  {
    id: "cotizar",
    title: "Hacer una cotización",
    content: (
      <>
        <ol>
          <li>
            Toca <b>Nueva cotización</b>, luego el micrófono, y cuenta el trabajo.
          </li>
          <li>Si prefieres, escríbelo o agrega hasta 6 fotos. Con una nota de voz, un texto o una foto es suficiente.</li>
          <li>
            Toca <b>Generar cotización</b> y revisa el resultado antes de mandarla.
          </li>
        </ol>
      </>
    ),
  },
  {
    id: "nota",
    title: "Qué decir en la nota de voz",
    content: (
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
    title: "Corregir lo que salió mal",
    content: (
      <>
        <p>
          Toca <b>Editar cotización</b> en el ticket recién hecho, o <b>Editar</b>, arriba, al abrirla en el celular. Puedes cambiar cantidades y precios,
          quitar o agregar conceptos y corregir los datos del cliente y del trabajo. Se puede mientras sea borrador o
          ya la hayas mandado; cuando el cliente la acepta, ya no cambia.
        </p>
        <p>
          Para repetir un trabajo parecido, abre la cotización y toca <b>Duplicar</b> (en el celular, dentro de <b>Más</b>): sale un borrador con los mismos
          conceptos y tus precios de hoy, sin el descuento que hayas dado. Al escribir el nombre, Coti te ofrece los clientes que ya cotizaste.
        </p>
      </>
    ),
  },
  {
    id: "negociar",
    title: "Negociar el precio en la obra",
    content: (
      <>
        <p>
          Abre la cotización y toca <b>Ajustar total</b> (en el celular, dentro de <b>Más</b>). Puedes dejarla en una cifra, como $15,000, o quitarle pesos o un
          porcentaje. La cifra que escribes es la que paga tu cliente, con IVA; Coti saca el descuento, el IVA y el anticipo.
        </p>
        <p>
          Para bajar el precio de una sola partida, toca <b>Editar cotización</b> y escríbelo. Ahí mismo,{" "}
          <b>Agregar concepto libre</b> suma algo que no está en tu lista; márcalo si también lo quieres en Mis precios.
          Lo que cambias en una cotización no cambia{" "}
          <AppLink href="/precios" className={link}>
            Mis precios
          </AppLink>
          .
        </p>
        <p>
          Si quedas por debajo de tu costo, Coti te avisa solo a ti. Tu cliente ve el descuento y el total. Si ya se la habías
          mandado, reenvíasela: no puede aceptar la versión anterior.
        </p>
      </>
    ),
  },
  {
    id: "mandar",
    title: "Mandarla al cliente",
    content: (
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
    title: "Cobrar el anticipo",
    content: (
      <>
        <p>
          Pon tu CLABE en{" "}
          <AppLink href="/negocio#cuenta" className={link}>
            Mi negocio
          </AppLink>
          . Cuando tu cliente acepta, su link le muestra a dónde depositar y un botón para mandarte el comprobante.
        </p>
        <p>
          El dinero llega directo a tu banco; Coti no lo cobra ni sabe si llegó. Cuando veas el depósito, abre la
          cotización y toca <b>Ya recibí el anticipo</b>.
        </p>
        <p>
          El porcentaje que pides siempre se pone en{" "}
          <AppLink href="/negocio#condiciones" className={link}>
            Mi negocio
          </AppLink>
          . Para un solo trabajo, abre la cotización y toca <b>Cambiar anticipo</b> (en el celular, dentro de <b>Más</b>): puede ser otro porcentaje o un monto
          fijo. Si ya la aceptaron, el anticipo no cambia.
        </p>
      </>
    ),
  },
  {
    id: "trabajo",
    title: "Hacer el trabajo y cobrar el saldo",
    content: (
      <>
        <p>
          Con el anticipo recibido, toca <b>Poner fecha de inicio</b>. Tu cliente la ve en su link y se la puedes avisar por
          WhatsApp. La puedes cambiar o quitar mientras no termines.
        </p>
        <p>
          Al terminar, toca <b>Ya terminé el trabajo</b>. El link de tu cliente le muestra el saldo y tu cuenta, y tú le
          escribes con <b>Cobrar el saldo</b>. Cuando el dinero llegue, toca <b>Ya recibí el saldo</b>.
        </p>
        <p>
          Si marcaste algo por error, lo corriges abajo de los botones o, en el celular, en <b>Más</b>: <b>Todavía no me dice que sí</b>,{" "}
          <b>No he recibido el anticipo</b>, <b>Todavía no termino</b> o <b>No he recibido el saldo</b>. El <b>Historial</b> de la cotización guarda cada paso y
          cada corrección.
        </p>
      </>
    ),
  },
  {
    id: "extras",
    title: "Cobrar un extra a media obra",
    content: (
      <>
        <p>
          Si sale más trabajo después de que tu cliente aceptó, abre la cotización y toca <b>Cobrar un extra</b> (en el celular, dentro de <b>Más</b>).
          Escribe qué es y cuánto paga tu cliente, con IVA. Antes de guardar ves cómo quedaría el saldo.
        </p>
        <p>
          <b>Mandar por WhatsApp</b> lo guarda y abre el chat con el precio y el link de siempre. Tu cliente lo acepta ahí, y hasta
          entonces se suma al saldo. La cotización que ya aceptó y el anticipo no cambian.
        </p>
        <p>
          En <b>Extras</b>, dentro de la cotización, lo puedes <b>Reenviar</b>. Si te contestó en persona, toca <b>Me dijo que sí</b>: se suma, y en su link dice que
          lo marcaste tú. Mientras no lo acepten lo puedes <b>Quitar</b>. Si ya lo aceptaron, <b>Cancelar extra</b> lo deja a la vista
          de los dos, sin cobrarlo. Un extra no se edita: quítalo o cancélalo y haz otro.
        </p>
        <p>
          Cuando ya marcaste el saldo como recibido no se agregan extras. Toca <b>No he recibido el saldo</b> o haz otra cotización.
        </p>
      </>
    ),
  },
  {
    id: "seguimiento",
    title: "Dar seguimiento",
    content: (
      <p>
        Si un cliente no contesta en 3 días, aceptó y no ha dado el anticipo en 2, o terminaste hace 2 y falta el saldo, aparece en{" "}
        <b>Hoy</b>, al principio de tus cotizaciones, con un mensaje listo. Esos recordatorios se ven al abrir Coti.
        Si no ha abierto el link, Coti te dice que se lo reenvíes; si lo abrió 3 veces o más, que le llames. Las veces que
        tú lo abres con tu sesión no cuentan. Cuando un cliente acepta la cotización o un extra, o te manda el comprobante del anticipo, Coti te escribe
        al correo con el que entras; lo apagas en{" "}
        <AppLink href="/negocio#correos" className={link}>
          Mi negocio
        </AppLink>
        . Coti no ve tu banco: revisa que el depósito haya llegado antes de confirmarlo.
        {notifications && (
          <>
            {" "}
            También te puede llegar un aviso al celular, incluso cuando abre su link por primera vez: actívalo en{" "}
            <AppLink href="/negocio#avisos" className={link}>
              Mi negocio
            </AppLink>
            . En iPhone, primero agrega Coti a tu pantalla de inicio.
          </>
        )}
      </p>
    ),
  },
  {
    id: "precios",
    title: "Tus precios y tu ganancia",
    content: (
      <>
        <p>
          Coti solo cotiza con los conceptos de tu lista. Si el trabajo pide algo que no está, no inventa un precio: lo deja
          en <b>Por confirmar en la visita</b>.
        </p>
        <p>
          En <b>Mis precios</b>, toca <b>Agregar</b> para cargar tu lista con una foto o un PDF, dictándola o pegándola de Excel. Coti la lee y tú revisas cada precio antes de
          guardarlo: si un precio no se lee, lo deja vacío para que lo pongas tú. Si un concepto ya está en tu lista, tú decides si cambia de precio.
        </p>
        <p>
          Para cambiar un precio o borrar un concepto, toca su renglón. El costo de cada concepto es opcional. Si lo pones, cada cotización te muestra la ganancia estimada. Solo la ves
          tú.
        </p>
      </>
    ),
  },
  {
    id: "datos",
    title: "Tus datos y tu cuenta",
    content: (
      <p>
        Coti no guarda las fotos ni el audio. En el{" "}
        <AppLink href="/privacidad" className={link}>
          Aviso de privacidad
        </AppLink>{" "}
        dice qué sí guarda, con quién lo comparte y cómo pedir que se borre. Las reglas para usar Coti están en los{" "}
        <AppLink href="/terminos" className={link}>
          Términos de uso
        </AppLink>
        .
      </p>
    ),
  },
  {
    id: "problemas",
    title: "Si algo no funciona",
    content: (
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

export default function HelpPage() {
  return (
    <>
      {/* The blue button is "Hacer una cotización", at the end of the help. */}
      <TopBar active="help" cta="quiet" />
      <Container as="main" id="contenido" className="flex flex-col gap-8 pb-24 pt-6 sm:pt-10 xl:gap-6 xl:pt-8">
        <PageHeader title="Ayuda" description="Cómo se usa Coti" />
        <CollapsibleTopics topics={topics(notificationsConfig() !== null)}>
          <div>
            <Button asChild size="lg" className="h-auto min-h-14 max-w-full py-2 text-center whitespace-normal">
              <AppLink href="/nueva">Hacer una cotización</AppLink>
            </Button>
          </div>
        </CollapsibleTopics>
      </Container>
      <Footer />
    </>
  );
}
