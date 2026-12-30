import GuidePage, { GuideLink } from "@/components/guides/GuidePage";
import type { Topic } from "@/components/Topics";
import { GUIDES } from "@/lib/guides";
import { pageMetadata } from "@/lib/seo";

const guide = GUIDES.howTo;
export const metadata = pageMetadata(guide);

const PRICE = [
  ["Material", "$4,200"],
  ["Mano de obra: 2 personas × 2 días × $700", "$2,800"],
  ["Traslados y consumibles", "$500"],
  ["Parte de tus gastos fijos", "$500"],
  ["Lo que te cuesta", "$8,000", true],
  ["Tu ganancia", "$2,000"],
  ["Precio antes de IVA", "$10,000", true],
  ["IVA 16%", "$1,600"],
  ["Total para tu cliente", "$11,600", true],
] as const;

const topics: Topic[] = [
  {
    id: "visita",
    title: "1. En la visita, mide y pregunta",
    content: (
      <>
        <p>Toma fotos de todo, también de lo que se ve bien. Antes de irte, ten la respuesta a esto:</p>
        <ul>
          <li>
            <b>Medidas:</b> largo, ancho y alto, o cuántas piezas. Anota la cuenta (“4 × 2.5”), no solo el resultado.
          </li>
          <li>
            <b>Estado:</b> qué hay que quitar, reparar o proteger antes de empezar.
          </li>
          <li>
            <b>Acceso:</b> escaleras, estacionamiento, agua, luz y horario en que te dejan trabajar.
          </li>
          <li>
            <b>Material:</b> quién lo compra y si ya hay una marca o un color decidido.
          </li>
          <li>
            <b>Fecha:</b> para cuándo lo quiere.
          </li>
          <li>
            <b>Quién decide:</b> si falta que lo vea alguien más, pide que esté o mándale también la cotización.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "conceptos",
    title: "2. Separa el trabajo en conceptos",
    content: (
      <>
        <p>
          Haz un renglón por cada cosa que se pueda medir o quitar. “Arreglar el baño, $8,500” no deja ver qué se está
          pagando. “Retirar piso, 6&nbsp;m²” y “colocar piso, 6&nbsp;m²” sí, y si tu cliente quiere gastar menos, sabes qué renglón
          mover.
        </p>
        <p>
          Usa la unidad con la que calculas: metro cuadrado para superficies, metro lineal para tubería o zoclo, pieza para
          muebles y servicio para lo que cobras completo.
        </p>
        <p>
          Lo que no pudiste ver o medir va aparte, como “por confirmar”, y sin precio. Un número al tanteo se vuelve el
          precio que tu cliente espera pagar.
        </p>
      </>
    ),
  },
  {
    id: "precio",
    title: "3. Saca tu costo y luego tu ganancia",
    content: (
      <>
        <p>Suma todo lo que sale de tu bolsa, incluido tu propio día de trabajo. Los números son un ejemplo; pon los tuyos.</p>
        <table className="type-body-sm w-full text-foreground">
          <caption className="sr-only">Cuenta de ejemplo: del costo al total con IVA</caption>
          <tbody className="divide-y border-y">
            {PRICE.map(([label, amount, strong]) => (
              <tr key={label} className={strong ? "bg-muted font-semibold" : undefined}>
                <th scope="row" className="px-3 py-2.5 text-left [font-weight:inherit]">
                  {label}
                </th>
                <td className="tnum px-3 py-2.5 text-right align-top">{amount}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          Tus gastos fijos son herramienta, teléfono, camioneta y lo que pagas aunque no haya trabajo. Súmalos por mes,
          divídelos entre los días que trabajas y carga los días que dure esta obra.
        </p>
        <p>
          <b>Cuidado con el porcentaje.</b> Esos $2,000 son 25% de tu costo, pero 20% de tu precio. Si quieres que 25% del
          precio sea ganancia, no multipliques por 1.25: divide el costo entre 0.75. Aquí saldría en $10,666.67 antes de
          IVA.
        </p>
        <p>Esta cuenta es tuya. A tu cliente le mandas los conceptos con su precio, no tu costo ni tu ganancia.</p>
      </>
    ),
  },
  {
    id: "anticipo",
    title: "4. Pide un anticipo que cubra el material",
    content: (
      <>
        <p>
          En el ejemplo, el material cuesta $4,200 y el total es de $11,600. Con 30% recibes $3,480 y pones dinero tuyo. Con
          40% recibes $4,640 y alcanza.
        </p>
        <p>
          Escribe el monto, para qué es y cuándo se paga el resto. En trabajos de varias semanas, reparte los pagos por
          avance: “al terminar la instalación”, “al entregar”.
        </p>
        <p>
          Si cobras IVA, aparta el del anticipo. Para la{" "}
          <GuideLink href="https://www.diputados.gob.mx/LeyesBiblio/pdf/LIVA.pdf">Ley del IVA</GuideLink>, los anticipos
          cuentan como cobrados cuando los recibes (artículo 1-B) y en los servicios el impuesto se paga conforme cobras
          (artículo 17), no hasta terminar la obra.
        </p>
      </>
    ),
  },
  {
    id: "vigencia",
    title: "5. Ponle fecha límite al precio",
    content: (
      <p>
        Escribe el día exacto: “precio válido hasta el 25 de marzo”. Para elegirlo, pregunta a tu proveedor cuánto tiempo te
        respeta el precio del material y no prometas más que eso. Si te buscan después, revisas los costos y mandas una
        nueva.
      </p>
    ),
  },
  {
    id: "no-incluye",
    title: "6. Escribe qué no incluye",
    content: (
      <>
        <p>Piensa en lo que tu cliente podría dar por hecho y ponlo con todas sus letras:</p>
        <ul>
          <li>Resanar y pintar después de abrir un muro.</li>
          <li>Retirar escombro o muebles viejos.</li>
          <li>Permisos, andamios o trabajo de otro oficio.</li>
          <li>Daños ocultos que aparezcan al abrir.</li>
        </ul>
        <p>
          Agrega qué pasa si sale algo más: “los trabajos extra se cotizan aparte y se hacen cuando usted los autorice”. Y
          cúmplelo: manda el precio del extra antes de hacerlo. En Coti lo haces con <b>Cobrar un extra</b>, en la cotización ya
          aceptada: tu cliente lo acepta en el mismo link y el saldo se actualiza.
        </p>
      </>
    ),
  },
  {
    id: "seguimiento",
    title: "7. Mándala y dale seguimiento",
    content: (
      <>
        <p>
          Pásala a un <GuideLink href={GUIDES.format.path}>formato con todas sus partes</GuideLink>, léela completa una vez y
          mándala. Luego anota tres fechas:
        </p>
        <ul>
          <li>A los 3 días, si no hay respuesta, preguntas.</li>
          <li>Un día antes de que venza, avisas.</li>
          <li>Si aceptó y a los 2 días no ha dado el anticipo, se lo recuerdas.</li>
        </ul>
        <p>
          Los textos para cada caso están en{" "}
          <GuideLink href={GUIDES.whatsapp.path}>cómo enviar una cotización por WhatsApp</GuideLink>.
        </p>
        <p>
          Cuando pierdas una, anota por qué: precio, fecha o que ya no lo hizo. Con varias apuntadas sabrás si tienes que
          revisar tus precios o contestar más rápido.
        </p>
      </>
    ),
  },
];

export default function HowToGuide() {
  return (
    <GuidePage
      guide={guide}
      answer="Mide en la visita, separa el trabajo en conceptos, suma lo que te cuesta y agrega tu ganancia y el IVA. Después escribe cuánto pides de anticipo, hasta cuándo vale el precio y qué no incluye. Estos son los siete pasos, con una cuenta de ejemplo."
      topics={topics}
      closing={{
        title: "Haz la cuenta una vez y úsala siempre",
        text: "En Coti guardas tu lista de precios y, si quieres, el costo de cada concepto. Con fotos y una nota de voz arma la cotización, y a ti te muestra la ganancia estimada. Tu cliente no la ve.",
      }}
    />
  );
}
