import type { Metadata } from "next";
import AppLink from "@/components/AppLink";
import LegalPage, { legalLink } from "@/components/LegalPage";
import type { Topic } from "@/components/Topics";
import { SESSION_DAYS } from "@/human/numeros";
import { contactName } from "@/lib/legal";
import { pageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  return pageMetadata({
    path: "/privacidad",
    title: "Aviso de privacidad",
    description: "Qué datos guarda Coti, para qué los usa, con quién los comparte y cómo pedir que los borre.",
    index: contactName() !== null,
  });
}

export default function PrivacyPage() {
  const r = contactName();
  const email = r ? (
    <a href={`mailto:${r.email}`} className={legalLink}>
      {r.email}
    </a>
  ) : (
    <b>[correo de contacto]</b>
  );

  const topics: Topic[] = [
    {
      id: "responsable",
      title: "Quién es responsable",
      content: (
        <>
          <p>
            <b>{r?.name ?? "[nombre del responsable]"}</b>, con domicilio en {r?.homeAddress ?? "[domicilio]"}, es
            responsable de los datos personales que Coti recaba de quienes tienen una cuenta. También atiende las
            solicitudes sobre esos datos, en {email}.
          </p>
          <p>
            Los datos que un negocio pone de sus propios clientes son responsabilidad de ese negocio. Coti los trata por su
            cuenta, solo para hacer y mostrar la cotización.
          </p>
        </>
      ),
    },
    {
      id: "datos",
      title: "Qué datos usamos",
      content: (
        <>
          <dl>
            <dt>De tu cuenta</dt>
            <dd>Tu correo, las fechas en que entras, la dirección IP y el tipo de navegador.</dd>
            <dt>De tu negocio</dt>
            <dd>Nombre, responsable, WhatsApp, ciudad, giro, RFC y correo, además de tus condiciones, precios y costos.</dd>
            <dt>Datos financieros</dt>
            <dd>Si los pones, tu CLABE, tu banco y el titular de la cuenta. No pedimos tarjetas ni contraseñas del banco.</dd>
            <dt>De tus cotizaciones</dt>
            <dd>
              Nombre y teléfono del cliente, dirección y descripción del trabajo, conceptos, montos y el texto de tu nota de
              voz o escrita.
            </dd>
            <dt>De los avisos al celular</dt>
            <dd>
              Solo si los activas: la dirección que tu navegador crea para recibirlos en ese equipo. Se borra cuando los
              desactivas o cierras sesión.
            </dd>
          </dl>
          <p>
            <b>Las fotos y el audio no se guardan.</b> Se usan para armar la cotización y después solo queda el texto de la
            nota y cuántas fotos mandaste. Si los usas para cargar tus precios, solo quedan los conceptos que tú guardas.
          </p>
          <p>
            No pedimos datos sensibles, como salud, religión u opiniones políticas. No los pongas en tus notas ni en tus
            fotos.
          </p>
        </>
      ),
    },
    {
      id: "finalidades",
      title: "Para qué los usamos",
      content: (
        <>
          <p>Todos estos usos son necesarios para darte el servicio:</p>
          <ul>
            <li>Crear tu cuenta y mandarte el código para entrar.</li>
            <li>Armar tus cotizaciones, el PDF y la página que ve tu cliente.</li>
            <li>Mostrarle a tu cliente a dónde depositar el anticipo, si pusiste tu CLABE. Requiere tu consentimiento.</li>
            <li>Recordarte a quién dar seguimiento.</li>
            <li>
              Avisarte por correo cuando tu cliente acepta o dice que ya depositó. Lo puedes apagar en Mi negocio.
            </li>
            <li>Evitar abusos, corregir fallas y responderte si nos escribes.</li>
          </ul>
          <p>No usamos tus datos para publicidad y no los vendemos.</p>
        </>
      ),
    },
    {
      id: "terceros",
      title: "Con quién los compartimos",
      content: (
        <>
          <p>Coti usa estos servicios, que reciben solo lo que necesitan para su parte. Varios procesan los datos fuera de México, por ejemplo en Estados Unidos:</p>
          <dl>
            <dt>Anthropic</dt>
            <dd>
              La inteligencia artificial que arma la cotización. Recibe las fotos, el texto de la nota, los nombres de tus
              conceptos y el nombre, giro y ciudad de tu negocio. Al cotizar no recibe tus precios ni tus costos. Si cargas tu
              lista con una foto, un PDF o tu voz, recibe esas imágenes o ese texto para leerla, con los precios que traiga.
            </dd>
            <dt>Groq</dt>
            <dd>Convierte en texto la nota de voz y los precios que dictas. Recibe el audio.</dd>
            <dt>Resend</dt>
            <dd>
              Manda los códigos para entrar y los avisos de tus cotizaciones por correo. Recibe tu correo y, en los avisos, el
              nombre del cliente, el folio y los montos.
            </dd>
            <dt>PostHog</dt>
            <dd>
              Mide cómo se usa Coti, graba las sesiones y registra los errores, con servidores en Estados Unidos. Las
              grabaciones ocultan los campos y el contenido de las cotizaciones. Recibe el identificador de la cuenta,
              sin correo ni nombre, la dirección IP, el tipo de navegador, lo que se hace en la pantalla y, de cada
              cotización con IA, el modelo, su costo y lo que tardó.
            </dd>
            <dt>Google, Apple, Mozilla o Microsoft</dt>
            <dd>
              Según tu navegador, entregan los avisos al celular que actives. El contenido va cifrado: nombre del cliente,
              folio y montos.
            </dd>
            <dt>Cloudflare</dt>
            <dd>Conecta el sitio con internet y lo protege. Pasa por ahí todo lo que mandas y recibes.</dd>
          </dl>
          <p>
            <b>Tu cliente</b> ve en su link los datos de tu negocio y, cuando acepta, tu cuenta para depositar. Cualquiera
            que tenga ese link lo puede abrir.
          </p>
          <p>Fuera de eso, solo entregamos datos si una autoridad competente lo ordena conforme a la ley.</p>
        </>
      ),
    },
    {
      id: "cliente",
      title: "Si recibió una cotización",
      content: (
        <>
          <p>
            El negocio que le cotizó puso en Coti su nombre, su teléfono y los datos del trabajo. Coti guarda también la
            fecha en que acepta, cuándo y cuántas veces abre su link y cuándo toca Mandar mi comprobante, y se lo avisa a ese
            negocio. Ese aviso sale por correo con Resend y lleva su nombre, el folio y los montos. No necesita cuenta. Cuando abre su link, usamos PostHog, con servidores en Estados
            Unidos, para medir el uso, grabar la visita con el contenido de la cotización oculto y registrar errores. No
            usamos sus datos para nada más.
          </p>
          <p>
            Para corregirlos o borrarlos, pídaselo a ese negocio. También puede escribirnos a {email} con el folio de la
            cotización y le pasamos su solicitud.
          </p>
        </>
      ),
    },
    {
      id: "derechos",
      title: "Ver, corregir o borrar tus datos",
      content: (
        <>
          <p>
            Puedes pedir acceso a tus datos, corregirlos, cancelarlos u oponerte a su uso (derechos ARCO), limitar cómo los
            usamos o retirar tu consentimiento. Es gratis. Muchos los cambias tú en Mi negocio y Mis precios; para lo demás:
          </p>
          <ol>
            <li>
              Escribe a {email} <b>desde el correo de tu cuenta</b>. Di tu nombre, qué datos y qué quieres que hagamos. Si
              es una corrección, pon el dato correcto.
            </li>
            <li>Podemos pedirte una identificación para confirmar que eres tú, o la de quien te representa.</li>
            <li>
              Te contestamos en un máximo de 20 días hábiles. Si procede, lo hacemos dentro de los 15 días hábiles
              siguientes.
            </li>
          </ol>
          <p>
            Si retiras el consentimiento para datos que el servicio necesita, como tu correo, tendremos que cerrar tu
            cuenta. Si no te contestamos o no estás de acuerdo, puedes acudir a la Secretaría Anticorrupción y Buen
            Gobierno.
          </p>
        </>
      ),
    },
    {
      id: "conservacion",
      title: "Cuánto tiempo los guardamos",
      content: (
        <p>
          Mientras tengas tu cuenta. Si pides borrarla, quitamos tus datos, tus precios y tus cotizaciones, y los links que
          mandaste dejan de funcionar. Las copias de respaldo se borran en un máximo de 90 días. Solo conservamos más tiempo
          lo que la ley nos obligue.
        </p>
      ),
    },
    {
      id: "telefono",
      title: "Lo que se queda en tu teléfono",
      content: (
        <p>
          Mientras armas una cotización, Coti guarda en tu teléfono las fotos, la nota de voz y lo que escribes, para que no
          las pierdas si se cierra la app o te quedas sin señal. Se borran de ahí cuando la cotización queda lista o cuando
          las descartas. Un borrador de más de 30 días se borra la siguiente vez que abres Nueva cotización; las que están
          por mandar esperan hasta que salen o las descartas. Si cierras sesión con algo pendiente, Coti te pregunta si lo
          guarda o lo borra; lo que se queda solo se muestra en tu cuenta.
        </p>
      ),
    },
    {
      id: "cookies",
      title: "Cookies",
      content: (
        <p>
          Coti usa una cookie para mantener tu sesión abierta, hasta {SESSION_DAYS} días. PostHog guarda en tu navegador una cookie y
          datos locales, hasta un año, para medir el uso y unir las visitas. No usamos cookies de publicidad. Si cierras la
          invitación para instalar Coti, tu navegador lo recuerda.
        </p>
      ),
    },
    {
      id: "cambios",
      title: "Cambios a este aviso",
      content: (
        <p>
          Publicamos los cambios en esta página, con su fecha. Si cambia para qué usamos tus datos o con quién los
          compartimos, te avisamos antes al correo de tu cuenta. Lee también los{" "}
          <AppLink href="/terminos" className={legalLink}>
            Términos de uso
          </AppLink>
          .
        </p>
      ),
    },
  ];

  return <LegalPage title="Aviso de privacidad" topics={topics} draft={!r} />;
}
