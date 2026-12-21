import type { Metadata } from "next";
import AppLink from "@/components/AppLink";
import LegalPage, { legalLink } from "@/components/LegalPage";
import type { Topic } from "@/components/Topics";
import { contactName } from "@/lib/legal";
import { pageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  return pageMetadata({
    path: "/terminos",
    title: "Términos de uso",
    description: "Las reglas para usar Coti: qué hace, qué te toca revisar a ti y cómo cerrar tu cuenta.",
    index: contactName() !== null,
  });
}

export default function TermsPage() {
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
      id: "que-es",
      title: "Qué es Coti",
      content: (
        <>
          <p>
            Coti te ayuda a hacer cotizaciones con fotos y notas de voz, y a mandarlas a tus clientes. Lo opera{" "}
            <b>{r?.name ?? "[nombre del responsable]"}</b>, con domicilio en {r?.homeAddress ?? "[domicilio]"}.
          </p>
          <p>Al crear tu cuenta aceptas estos términos. Si no estás de acuerdo, no la crees.</p>
        </>
      ),
    },
    {
      id: "cuenta",
      title: "Tu cuenta",
      content: (
        <ul>
          <li>Necesitas ser mayor de edad y poner datos verdaderos de tu negocio.</li>
          <li>Entras con un código que llega a tu correo. Quien tenga acceso a ese correo puede entrar a tu cuenta: cuídalo.</li>
          <li>Si crees que alguien más entró, escríbenos a {email}.</li>
        </ul>
      ),
    },
    {
      id: "precio",
      title: "Cuánto cuesta",
      content: (
        <p>
          Hoy Coti es gratis, con un límite de cotizaciones por día. Si algún día tiene costo, te avisamos antes y tú decides
          si sigues. No te cobramos nada sin que lo aceptes.
        </p>
      ),
    },
    {
      id: "revisar",
      title: "Lo que te toca revisar",
      content: (
        <>
          <p>
            Coti usa inteligencia artificial y <b>se puede equivocar</b> en medidas, conceptos o datos del cliente. Revisa
            cada cotización antes de mandarla.
          </p>
          <ul>
            <li>Los precios son los tuyos. Las listas para empezar son ejemplos: ajústalas a lo que tú cobras.</li>
            <li>Lo que mandas es una oferta de tu negocio, y tú respondes por ella.</li>
            <li>La cotización no es una factura. Tus impuestos y tus facturas corren por tu cuenta.</li>
          </ul>
        </>
      ),
    },
    {
      id: "trato",
      title: "El trato con tu cliente",
      content: (
        <p>
          El acuerdo es entre tú y tu cliente. Coti no participa en él: no hace el trabajo, no lo garantiza, no recibe ni
          guarda el anticipo y no confirma si llegó. Las aclaraciones sobre el trabajo o el pago se ven directamente entre
          ustedes.
        </p>
      ),
    },
    {
      id: "clientes",
      title: "Los datos de tus clientes",
      content: (
        <p>
          Pon solo los datos que necesitas para cotizar y que tu cliente te dio para eso. Tú eres responsable de ellos y de
          atender lo que te pida sobre sus datos. Coti los usa como explica el{" "}
          <AppLink href="/privacidad" className={legalLink}>
            Aviso de privacidad
          </AppLink>
          .
        </p>
      ),
    },
    {
      id: "uso",
      title: "Lo que no se permite",
      content: (
        <>
          <ul>
            <li>Hacerte pasar por otra persona o negocio, o mandar cotizaciones falsas.</li>
            <li>Subir fotos, audios o textos ilegales o que no tienes derecho a usar.</li>
            <li>Intentar entrar a datos de otros, saltarte los límites o saturar el servicio.</li>
          </ul>
          <p>Si pasa, podemos suspender la cuenta. Te decimos por qué y puedes responder, salvo que la ley lo impida.</p>
        </>
      ),
    },
    {
      id: "contenido",
      title: "Tu información es tuya",
      content: (
        <p>
          Tus precios, fotos, notas y cotizaciones siguen siendo tuyos. Nos das permiso de usarlos solo para darte el
          servicio. La marca, el diseño y el código de Coti se rigen por sus propias licencias.
        </p>
      ),
    },
    {
      id: "disponibilidad",
      title: "Fallas y responsabilidad",
      content: (
        <>
          <p>
            Coti está empezando. Puede fallar, estar fuera de línea un rato o cambiar. Descarga el PDF de las cotizaciones
            que necesites conservar.
          </p>
          <p>
            Hasta donde la ley lo permite, no respondemos por trabajos, ventas o ganancias que se pierdan por una falla o por
            una cotización que no se revisó. Nada de esto limita los derechos que la ley te da como consumidor ni nuestra
            responsabilidad cuando haya dolo o mala fe.
          </p>
        </>
      ),
    },
    {
      id: "cerrar",
      title: "Cerrar tu cuenta",
      content: (
        <p>
          Puedes cerrarla cuando quieras: escribe a {email} desde el correo de tu cuenta. Al borrarla se quitan tus
          cotizaciones y los links que mandaste dejan de funcionar. Si nosotros cerramos Coti, te avisamos con al menos 30
          días para que guardes lo tuyo.
        </p>
      ),
    },
    {
      id: "cambios",
      title: "Cambios y ley aplicable",
      content: (
        <>
          <p>
            Si cambiamos estos términos en algo importante, te avisamos a tu correo antes de que apliquen. Si no estás de
            acuerdo, puedes cerrar tu cuenta.
          </p>
          <p>
            Aplican las leyes de México y los tribunales que correspondan según esas leyes. Si tienes un problema, escríbenos
            primero a {email}.
          </p>
        </>
      ),
    },
  ];

  return <LegalPage title="Términos de uso" topics={topics} draft={!r} />;
}
