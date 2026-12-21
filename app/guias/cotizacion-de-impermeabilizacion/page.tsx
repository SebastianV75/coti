import GuidePage, { GuideLink } from "@/components/guides/GuidePage";
import SampleQuote, { type SampleItem } from "@/components/guides/SampleQuote";
import type { Topic } from "@/components/Topics";
import { GUIDES } from "@/lib/guides";
import { pageMetadata } from "@/lib/seo";
import { TEMPLATES } from "@/lib/templates";

const guide = GUIDES.waterproofing;
export const metadata = pageMetadata(guide);

const ACRYLIC = "https://mex.sika.com/dam/dms/mx01/7/sika-acril-techo.pdf";
const MEMBRANE = "https://mex.sika.com/dam/dms/mx01/6/sikashield-p45-smx4mm.pdf";
const PROFECO =
  "https://www.gob.mx/cms/uploads/attachment/file/815265/ESTUDIO_CALIDAD_IMPERMEABILIZANTES_3A_BLANCOS.pdf";

/** The same note and sample prices a new business gets in the app. */
const template = TEMPLATES.find((t) => t.trade === "Impermeabilización")!;
/** 8 × 12 m from the note; the reinforcement is one service. The cracks have no length, so they are not priced. */
const QUANTITIES: Record<string, number> = {
  "Limpieza y preparación de superficie": 96,
  "Impermeabilizante acrílico 5 años (3 capas)": 96,
  "Refuerzo en zona de tinaco o bajada": 1,
};
const items: SampleItem[] = template.concepts
  .filter((c) => c.concept in QUANTITIES)
  .map((c) => ({ ...c, quantity: QUANTITIES[c.concept] }));

const topics: Topic[] = [
  {
    id: "medir",
    title: "Qué medir en la azotea",
    content: (
      <>
        <ul>
          <li>
            <b>Losa, en m²:</b> largo por ancho. Si no es un rectángulo, divídela en partes y súmalas.
          </li>
          <li>
            <b>Pretiles, en m²:</b> el contorno por la altura que vas a cubrir. En una azotea de 8 × 12 el contorno mide 40
            m; si subes 30&nbsp;cm, son 12&nbsp;m² más. Sobre 96&nbsp;m² de losa, es 12.5% de material que se olvida fácil.
          </li>
          <li>
            <b>Grietas, en metros lineales:</b> recórrelas con la cinta y anota cuáles son más anchas.
          </li>
          <li>
            <b>Detalles, por pieza:</b> bajadas de agua, domos, bases de tinaco, tubos y antenas.
          </li>
        </ul>
        <p>
          El <GuideLink href={PROFECO}>estudio de impermeabilizantes de Profeco</GuideLink> recomienda poner malla de
          refuerzo en puntos críticos como bajadas pluviales, contornos de domos, chaflanes y bases de antena. Cuéntalos en
          la visita para que no salgan de tu ganancia.
        </p>
      </>
    ),
  },
  {
    id: "revisar",
    title: "Qué revisar antes de prometer un sistema",
    content: (
      <>
        <p>
          Estos datos son de dos fichas técnicas de Sika México: un{" "}
          <GuideLink href={ACRYLIC}>acrílico</GuideLink> y un <GuideLink href={MEMBRANE}>prefabricado</GuideLink>. Sirven
          para saber qué buscar; al cotizar, usa la ficha del producto que vas a poner.
        </p>
        <dl>
          <dt>Charcos</dt>
          <dd>
            El acrílico no se debe aplicar donde el agua se encharca por mucho tiempo. El prefabricado pide una pendiente
            mínima de 2% y no acepta zonas con agua por más de 24 horas. Si hay charcos, cotiza primero la pendiente.
          </dd>
          <dt>Impermeabilizante anterior</dt>
          <dd>
            La ficha del prefabricado pide retirar por completo una capa que no sea compatible. Si la anterior es de asfalto
            modificado, hay que revisar si se quita o se puede poner encima.
          </dd>
          <dt>Grietas</dt>
          <dd>
            La ficha del acrílico pide tratar aparte las de más de 1&nbsp;mm o con movimiento: limpiarlas, ranurarlas y
            rellenarlas con sellador de poliuretano. Es trabajo y material que va en su propio renglón.
          </dd>
          <dt>Losa nueva</dt>
          <dd>Las dos fichas piden 28 días de curado del concreto.</dd>
          <dt>Clima</dt>
          <dd>
            El acrílico se aplica con la losa entre 5 y 35&nbsp;°C y la humedad del aire en 80% como máximo. A 20&nbsp;°C tarda cerca de
            24 horas en resistir la lluvia. Pon en la cotización que la fecha depende del clima.
          </dd>
        </dl>
      </>
    ),
  },
  {
    id: "conceptos",
    title: "Conceptos y unidad de cada uno",
    content: (
      <>
        <ul>
          <li>
            <b>Limpieza y preparación:</b> m².
          </li>
          <li>
            <b>Retiro del impermeabilizante anterior:</b> m², y el acarreo por viaje.
          </li>
          <li>
            <b>Sellado de grietas:</b> metro lineal.
          </li>
          <li>
            <b>Sistema impermeable:</b> m². Escribe el producto, cuántas manos y si lleva malla.
          </li>
          <li>
            <b>Refuerzo en bajadas, domos o tinaco:</b> pieza o servicio.
          </li>
        </ul>
        <p>
          <b>Cuánto material comprar.</b> La ficha de ese acrílico marca una mano de 0.7&nbsp;L/m² y otra de 0.6: 1.3&nbsp;L por metro.
          Para 96&nbsp;m² son 124.8&nbsp;L, o sea 7 cubetas de 19&nbsp;L. La misma ficha avisa que es un consumo teórico: una losa porosa o
          dispareja pide más. El primario y la malla van aparte.
        </p>
        <p>
          Para pasar del material al precio, sigue la cuenta de{" "}
          <GuideLink href={`${GUIDES.howTo.path}#precio`}>costo y ganancia</GuideLink>.
        </p>
      </>
    ),
  },
  {
    id: "exclusiones",
    title: "Qué dejar fuera por escrito",
    content: (
      <>
        <p>Si no lo vas a hacer, dilo en “No incluye”:</p>
        <ul>
          <li>Corregir pendientes o hacer chaflanes.</li>
          <li>Reparar varilla expuesta o partes sueltas de la losa.</li>
          <li>Mover o desconectar tinacos, calentadores solares o equipos de aire.</li>
          <li>Arreglar fugas de tubería.</li>
          <li>Resanar y pintar las manchas de humedad por dentro.</li>
        </ul>
        <p>
          En la garantía, separa la del fabricante de la tuya por mano de obra y di qué la anula, como perforar la azotea
          para poner una antena. “5 años” en la cubeta no dice quién responde si hay una filtración.
        </p>
      </>
    ),
  },
  {
    id: "ejemplo",
    title: "Ejemplo: de la nota de voz a la cotización",
    content: (
      <>
        <p>Esto es lo que dirías al bajar de la azotea:</p>
        <blockquote className="rounded-lg bg-muted px-4 py-3 text-foreground inset-shadow-well">“{template.note}”</blockquote>
        <p>Con esas medidas y una lista de precios de muestra, queda así:</p>
        <SampleQuote
          folio="COT-0043"
          business="Azoteas del Valle"
          client="Ricardo Ortega · 33 1234 5678"
          job="Impermeabilización de azotea de 8 × 12 m"
          items={items}
          depositPct={50}
          toConfirm="Metros lineales de grieta por sellar."
          terms={[
            ["No incluye", "pretiles, corrección de pendientes ni pintura interior."],
            ["Inicio", "la próxima semana, si no llueve."],
          ]}
        />
        <p>
          La nota dice que hay grietas, pero no cuántos metros. Por eso el sellado queda por confirmar y no con un precio
          inventado. Tampoco menciona los pretiles: si los vas a cubrir, di su medida en la misma nota.
        </p>
        <p>
          Cuando la tengas, estos <GuideLink href={GUIDES.whatsapp.path}>mensajes de WhatsApp</GuideLink> te sirven para
          mandarla y dar seguimiento.
        </p>
      </>
    ),
  },
];

export default function WaterproofingGuide() {
  return (
    <GuidePage
      guide={guide}
      answer="Mide la losa y los pretiles en metros cuadrados, las grietas en metros lineales y cuenta aparte bajadas, domos y bases de tinaco. Revisa si hay charcos o un impermeabilizante anterior, porque eso cambia el sistema y el precio. Cada cosa va en su renglón."
      topics={topics}
      closing={{
        title: "Díctala desde la azotea",
        text: "Sube fotos y graba una nota como la del ejemplo. Coti la cotiza con tu lista de precios y deja en Por confirmar en la visita lo que no tenga medida. Tú la revisas y la mandas por WhatsApp.",
      }}
    />
  );
}
