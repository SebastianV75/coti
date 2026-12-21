import CopyText from "@/components/guides/CopyText";
import GuidePage, { GuideLink } from "@/components/guides/GuidePage";
import type { Topic } from "@/components/Topics";
import { GUIDES } from "@/lib/guides";
import { pageMetadata } from "@/lib/seo";

const guide = GUIDES.whatsapp;
export const metadata = pageMetadata(guide);

const SEND = `Hola, [nombre]. Soy [tu nombre], de [tu negocio]. Le mando la cotización de [trabajo].

Total: $[total], con IVA.
Anticipo para apartar la fecha: $[anticipo].
El precio vale hasta el [fecha].

Si está de acuerdo, respóndame “acepto” y le paso los datos para el anticipo. Si tiene una duda, por aquí la vemos.`;

const FOLLOW_UP = `Hola, [nombre]. ¿Pudo revisar la cotización de [trabajo] que le mandé el [día]?

El total es de $[total] y el precio vale hasta el [fecha]. Si algo no quedó claro o quiere cambiar algo, dígame y lo ajustamos.

Si prefiere dejarlo para después, también me sirve saberlo. Gracias.`;

const DEPOSIT = `Hola, [nombre]. Gracias por aceptar la cotización de [trabajo].

Para apartar el [fecha de inicio] falta el anticipo de $[anticipo]. Estos son los datos:

Banco: [banco]
CLABE: [18 dígitos]
A nombre de: [titular]
Concepto: [folio]

Cuando lo haga, mándeme el comprobante por aquí. En cuanto vea el depósito le confirmo la fecha.`;

const topics: Topic[] = [
  {
    id: "pdf",
    title: "Manda el PDF como documento",
    content: (
      <>
        <ol>
          <li>
            Guarda la cotización en PDF con un nombre que tu cliente reconozca: “Cotización 042 pintura de sala.pdf”. Si
            todavía no la tienes, usa este <GuideLink href={GUIDES.format.path}>formato de cotización</GuideLink>.
          </li>
          <li>Abre el chat y revisa que sea el cliente correcto. Lee otra vez el nombre, las medidas y el total.</li>
          <li>
            Toca el botón de adjuntar, elige <b>Documento</b> y busca el PDF.
          </li>
          <li>Escribe el mensaje en el mismo chat. Así ve el total sin abrir el archivo.</li>
        </ol>
        <p>
          Evita mandar solo una foto de la libreta: cuesta leerla y tu cliente no puede buscarla por nombre cuando la
          necesite.
        </p>
      </>
    ),
  },
  {
    id: "envio",
    title: "El mensaje para enviarla",
    content: (
      <>
        <p>Cambia lo que está entre corchetes. Va de usted; si a tu cliente le hablas de tú, ajústalo.</p>
        <CopyText title="Envío de la cotización" text={SEND} />
        <p>
          Pon el total que de verdad va a pagar. La{" "}
          <GuideLink href="https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPC.pdf">
            Ley Federal de Protección al Consumidor
          </GuideLink>{" "}
          (artículo 7 Bis) pide informar el monto total con impuestos y cualquier otro cargo. Un “más IVA” al final del
          mensaje deja a tu cliente haciendo la cuenta.
        </p>
      </>
    ),
  },
  {
    id: "seguimiento",
    title: "Si no contesta en 3 días",
    content: (
      <>
        <p>Pregunta si la pudo ver y dale una salida fácil. Un “no por ahora” también te sirve para acomodar tu semana.</p>
        <CopyText title="Seguimiento a los 3 días" text={FOLLOW_UP} />
        <p>
          Si te dice que está caro, pregunta contra qué la compara antes de bajar el precio. Quizá la otra cotización no
          incluye el material o la preparación. Si su presupuesto no alcanza, quita un concepto y manda la nueva versión,
          en vez de hacer lo mismo por menos.
        </p>
        <p>Si tampoco responde, escribe una última vez un día antes de que venza el precio. Después, déjalo.</p>
      </>
    ),
  },
  {
    id: "anticipo",
    title: "Si aceptó y falta el anticipo",
    content: (
      <>
        <p>Manda los datos completos en un solo mensaje, para que no tenga que pedírtelos por partes.</p>
        <CopyText title="Recordatorio del anticipo" text={DEPOSIT} />
        <p>
          Antes de comprar material, busca el depósito en la app de tu banco. La captura que te mandan no confirma que el
          dinero ya llegó.
        </p>
      </>
    ),
  },
  {
    id: "cambios",
    title: "Si pide un cambio",
    content: (
      <>
        <p>
          Manda otro PDF con folio y fecha nuevos, y escribe cuál sustituye: “Esta cotización 043 reemplaza a la 042”. Con
          dos archivos parecidos en el chat, es fácil que cada quien se quede con un total distinto.
        </p>
        <p>
          Pídele que responda “acepto” a la versión final, aunque ya te haya dicho que sí por teléfono. Así los dos pueden
          volver a leer qué se acordó.
        </p>
      </>
    ),
  },
  {
    id: "guardar",
    title: "Guarda los mensajes en tu celular",
    content: (
      <p>
        En WhatsApp Business puedes guardarlos como{" "}
        <GuideLink href="https://faq.whatsapp.com/1791149784551042/?locale=es_LA">respuestas rápidas</GuideLink>: escribes
        “/” en el chat, eliges el mensaje y lo completas antes de mandarlo. Si usas el WhatsApp normal, guárdalos en una
        nota del celular.
      </p>
    ),
  },
];

export default function WhatsAppGuide() {
  return (
    <GuidePage
      guide={guide}
      answer="Manda la cotización en PDF y, en el mismo chat, un mensaje corto con cuatro datos: qué trabajo es, cuánto cuesta en total, hasta cuándo vale el precio y cómo aceptarla. Si no te contestan, escribe a los 3 días. Aquí están los mensajes para copiar."
      topics={topics}
      closing={{
        title: "O deja que Coti escriba el mensaje",
        text: "Coti arma tu cotización con fotos y una nota de voz, y abre WhatsApp con el mensaje escrito y un link. Tu cliente la acepta ahí sin crear cuenta y baja el PDF. Si pasan 3 días sin respuesta, te aparece en Seguimiento de hoy.",
      }}
    />
  );
}
