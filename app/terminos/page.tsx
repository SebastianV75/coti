import type { Metadata } from "next";
import Enlace from "@/components/Enlace";
import PaginaLegal, { enlaceLegal } from "@/components/PaginaLegal";
import type { Tema } from "@/components/Temas";
import { responsable } from "@/lib/legal";

export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  return {
    title: "Términos de uso",
    description: "Las reglas para usar Coti: qué hace, qué te toca revisar a ti y cómo cerrar tu cuenta.",
    ...(responsable() ? {} : { robots: { index: false } }),
  };
}

export default function TerminosPage() {
  const r = responsable();
  const correo = r ? (
    <a href={`mailto:${r.correo}`} className={enlaceLegal}>
      {r.correo}
    </a>
  ) : (
    <b>[correo de contacto]</b>
  );

  const temas: Tema[] = [
    {
      id: "que-es",
      titulo: "Qué es Coti",
      contenido: (
        <>
          <p>
            Coti te ayuda a hacer cotizaciones con fotos y notas de voz, y a mandarlas a tus clientes. Lo opera{" "}
            <b>{r?.nombre ?? "[nombre del responsable]"}</b>, con domicilio en {r?.domicilio ?? "[domicilio]"}.
          </p>
          <p>Al crear tu cuenta aceptas estos términos. Si no estás de acuerdo, no la crees.</p>
        </>
      ),
    },
    {
      id: "cuenta",
      titulo: "Tu cuenta",
      contenido: (
        <ul>
          <li>Necesitas ser mayor de edad y poner datos verdaderos de tu negocio.</li>
          <li>Entras con un código que llega a tu correo. Quien tenga acceso a ese correo puede entrar a tu cuenta: cuídalo.</li>
          <li>Si crees que alguien más entró, escríbenos a {correo}.</li>
        </ul>
      ),
    },
    {
      id: "precio",
      titulo: "Cuánto cuesta",
      contenido: (
        <p>
          Hoy Coti es gratis, con un límite de cotizaciones por día. Si algún día tiene costo, te avisamos antes y tú decides
          si sigues. No te cobramos nada sin que lo aceptes.
        </p>
      ),
    },
    {
      id: "revisar",
      titulo: "Lo que te toca revisar",
      contenido: (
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
      titulo: "El trato con tu cliente",
      contenido: (
        <p>
          El acuerdo es entre tú y tu cliente. Coti no participa en él: no hace el trabajo, no lo garantiza, no recibe ni
          guarda el anticipo y no confirma si llegó. Las aclaraciones sobre el trabajo o el pago se ven directamente entre
          ustedes.
        </p>
      ),
    },
    {
      id: "clientes",
      titulo: "Los datos de tus clientes",
      contenido: (
        <p>
          Pon solo los datos que necesitas para cotizar y que tu cliente te dio para eso. Tú eres responsable de ellos y de
          atender lo que te pida sobre sus datos. Coti los usa como explica el{" "}
          <Enlace href="/privacidad" className={enlaceLegal}>
            Aviso de privacidad
          </Enlace>
          .
        </p>
      ),
    },
    {
      id: "uso",
      titulo: "Lo que no se permite",
      contenido: (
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
      titulo: "Tu información es tuya",
      contenido: (
        <p>
          Tus precios, fotos, notas y cotizaciones siguen siendo tuyos. Nos das permiso de usarlos solo para darte el
          servicio. La marca, el diseño y el código de Coti se rigen por sus propias licencias.
        </p>
      ),
    },
    {
      id: "disponibilidad",
      titulo: "Fallas y responsabilidad",
      contenido: (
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
      titulo: "Cerrar tu cuenta",
      contenido: (
        <p>
          Puedes cerrarla cuando quieras: escribe a {correo} desde el correo de tu cuenta. Al borrarla se quitan tus
          cotizaciones y los links que mandaste dejan de funcionar. Si nosotros cerramos Coti, te avisamos con al menos 30
          días para que guardes lo tuyo.
        </p>
      ),
    },
    {
      id: "cambios",
      titulo: "Cambios y ley aplicable",
      contenido: (
        <>
          <p>
            Si cambiamos estos términos en algo importante, te avisamos a tu correo antes de que apliquen. Si no estás de
            acuerdo, puedes cerrar tu cuenta.
          </p>
          <p>
            Aplican las leyes de México y los tribunales que correspondan según esas leyes. Si tienes un problema, escríbenos
            primero a {correo}.
          </p>
        </>
      ),
    },
  ];

  return <PaginaLegal titulo="Términos de uso" temas={temas} borrador={!r} />;
}
