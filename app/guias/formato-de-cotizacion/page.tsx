import CopyText from "@/components/guides/CopyText";
import GuidePage, { GuideLink } from "@/components/guides/GuidePage";
import SampleQuote from "@/components/guides/SampleQuote";
import type { Topic } from "@/components/Topics";
import { GUIDES } from "@/lib/guides";
import { pageMetadata } from "@/lib/seo";

const guide = GUIDES.format;
export const metadata = pageMetadata(guide);

const LFPC = "https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPC.pdf";
const LIVA = "https://www.diputados.gob.mx/LeyesBiblio/pdf/LIVA.pdf";
const CFF = "https://www.diputados.gob.mx/LeyesBiblio/pdf/CFF.pdf";

const BLANK = `COTIZACIÓN [folio]
Fecha: [día, mes y año]
Vigente hasta: [día, mes y año]

DE: [tu nombre o negocio]
Teléfono: [teléfono]
RFC: [si facturas]

PARA: [nombre del cliente]
Teléfono: [teléfono]
Lugar del trabajo: [dirección]

TRABAJO: [qué se va a hacer, en una línea]

CONCEPTOS
1. [concepto]: [cantidad] [unidad] × $[precio] = $[importe]
2. [concepto]: [cantidad] [unidad] × $[precio] = $[importe]

Subtotal: $[suma de importes]
IVA: $[impuesto]
TOTAL: $[total]

Anticipo: $[monto], para [comprar material / apartar la fecha]
Resto: $[monto], al [terminar / entregar]
Inicio: [fecha]. Duración: [días]

NO INCLUYE: [lo que tu cliente podría dar por hecho]
POR CONFIRMAR: [lo que no se pudo medir o ver]
GARANTÍA: [tiempo, qué cubre y qué no]`;

const topics: Topic[] = [
  {
    id: "ejemplo",
    title: "Ejemplo lleno",
    content: (
      <>
        <p>Es un trabajo de pintura, pero las partes sirven para cualquier servicio que cobres por concepto.</p>
        <SampleQuote
          folio="COT-0042"
          business="Pinturas Robles · 33 0000 0000"
          client="Laura Mendoza · 33 0000 0001"
          job="Pintar sala y comedor en Tlaquepaque"
          dates="10 de marzo. Vigente hasta el 25 de marzo"
          items={[
            { concept: "Resane y plastecido de muros", quantity: 10, unit: "m²", price: 120 },
            { concept: "Pintura vinílica interior, 2 manos, con material", quantity: 60, unit: "m²", price: 95 },
          ]}
          depositPct={50}
          terms={[
            ["Forma de pago", "anticipo para comprar material y el resto al entregar."],
            ["Tiempo", "3 días de trabajo. Inicio el 30 de marzo."],
            ["No incluye", "techos, puertas, reparación de humedad ni mover muebles pesados."],
            ["Garantía", "6 meses en mano de obra. No cubre golpes ni humedad del muro."],
          ]}
        />
      </>
    ),
  },
  {
    id: "partes",
    title: "Qué va en cada parte",
    content: (
      <dl>
        <dt>Tus datos</dt>
        <dd>Nombre o negocio y un teléfono donde sí contestes. Agrega tu RFC si vas a facturar.</dd>
        <dt>Folio y fechas</dt>
        <dd>
          Un número que no se repita, el día en que la hiciste y el último día en que respetas el precio. Con el folio, tú
          y tu cliente saben de cuál versión hablan.
        </dd>
        <dt>Cliente y lugar</dt>
        <dd>A quién se la haces y dónde es el trabajo. No siempre es la misma dirección.</dd>
        <dt>Conceptos</dt>
        <dd>
          Qué haces, cuánto, en qué unidad y a qué precio. Di si el material va incluido. “60&nbsp;m² de pintura vinílica, 2
          manos, con material” se puede comparar; “pintar sala” no.
        </dd>
        <dt>Subtotal, IVA y total</dt>
        <dd>En tres renglones separados. El total es lo que se paga, sin cargos que aparezcan después.</dd>
        <dt>Anticipo y forma de pago</dt>
        <dd>El monto en pesos, no solo el porcentaje, y cuándo se paga lo demás.</dd>
        <dt>No incluye</dt>
        <dd>
          Lo que tu cliente podría dar por hecho. En la guía de{" "}
          <GuideLink href={`${GUIDES.howTo.path}#no-incluye`}>cómo hacer una cotización</GuideLink> hay más ejemplos.
        </dd>
        <dt>Garantía</dt>
        <dd>Cuánto dura, qué cubre y qué la anula.</dd>
      </dl>
    ),
  },
  {
    id: "copiar",
    title: "Formato en blanco para copiar",
    content: (
      <>
        <p>Pégalo en Word, en Google Docs o en una nota. Borra los renglones que no uses y guárdalo como PDF.</p>
        <CopyText title="Formato de cotización" text={BLANK} />
      </>
    ),
  },
  {
    id: "excel",
    title: "Si lo haces en Excel",
    content: (
      <>
        <p>
          Usa cinco columnas: concepto (A), cantidad (B), unidad (C), precio (D) e importe (E). Con los conceptos en los
          renglones 2 al 9, estas fórmulas hacen las cuentas:
        </p>
        <ul>
          <li>
            Importe, en E2: <code className="type-code text-foreground">=B2*D2</code>. Cópiala hasta E9.
          </li>
          <li>
            Subtotal, en E10: <code className="type-code text-foreground">=SUMA(E2:E9)</code>
          </li>
          <li>
            IVA del 16%, en E11: <code className="type-code text-foreground">=E10*0.16</code>
          </li>
          <li>
            Total, en E12: <code className="type-code text-foreground">=E10+E11</code>
          </li>
        </ul>
        <p>
          Manda el PDF, no el archivo de Excel: en el celular las columnas se pueden cortar y cualquiera puede cambiar un
          número.
        </p>
      </>
    ),
  },
  {
    id: "iva",
    title: "Cómo poner el IVA",
    content: (
      <>
        <p>
          La <GuideLink href={LIVA}>Ley del IVA</GuideLink> (artículo 1) incluye los servicios independientes, fija la tasa
          del 16% y pide cobrar el impuesto de forma expresa y por separado. En el ejemplo: $6,900.00 de subtotal, $1,104.00
          de IVA y $8,004.00 de total.
        </p>
        <p>
          Hay actividades exentas y estímulos con otras reglas. Si no sabes cuál te toca, pregúntale a tu contador antes de
          poner el precio.
        </p>
        <p>
          La cotización no es una factura. Si te toca expedir un comprobante fiscal, se emite por medio del SAT, como dice
          el <GuideLink href={CFF}>Código Fiscal de la Federación</GuideLink> (artículo 29).
        </p>
      </>
    ),
  },
  {
    id: "ley",
    title: "Qué pide la ley al dar un presupuesto",
    content: (
      <>
        <p>
          Cuando le trabajas a un consumidor, la <GuideLink href={LFPC}>Ley Federal de Protección al Consumidor</GuideLink>{" "}
          dice, entre otras cosas:
        </p>
        <ul>
          <li>
            <b>Presupuesto por escrito, antes de empezar.</b> En reparaciones debe describir el servicio, el costo de
            refacciones y de mano de obra, y su vigencia (artículo 59).
          </li>
          <li>
            <b>Total con impuestos y cualquier otro cargo</b>, a la vista (artículo 7 Bis).
          </li>
          <li>
            <b>Si ofreces garantía, mínimo 90 días</b> desde que terminas el servicio (artículo 77). Se entrega por escrito,
            con su alcance, duración, condiciones y cómo hacerla válida (artículo 78).
          </li>
        </ul>
        <p>Esto es un resumen, no asesoría legal. Para un contrato grande, consulta a un abogado.</p>
      </>
    ),
  },
];

export default function FormatGuide() {
  return (
    <GuidePage
      guide={guide}
      answer="Una cotización de servicios lleva tus datos y los del cliente, folio, fecha y vigencia, los conceptos con cantidad y precio, el total con IVA, el anticipo, lo que no incluye y la garantía. Aquí hay una llena y el mismo formato en blanco para copiarlo."
      topics={topics}
      closing={{
        title: "O que el formato se llene solo",
        text: "Coti lee tus fotos y tu nota de voz, toma los precios de tu lista y te da el PDF con folio, conceptos, IVA, anticipo, vigencia y garantía. Lo revisas y lo corriges antes de mandarlo.",
      }}
    />
  );
}
