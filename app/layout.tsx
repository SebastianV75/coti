import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import localFont from "next/font/local";
import { Toaster } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";
import "./globals.css";

/*
 * Geist para leer y para títulos (gruesa y apretada, como el total de un ticket).
 * Geist Mono para folios, cifras de renglón y etiquetas, como la impresión térmica.
 */
// Los archivos van en el repo (subconjunto latin de Google Fonts): con next/font/google el
// build los descargaba cada vez y, cuando la descarga fallaba, no se desplegaba.
const sans = localFont({
  src: "./fonts/geist-latin.woff2",
  weight: "100 900",
  variable: "--font-body",
  display: "swap",
});

const mono = localFont({
  src: "./fonts/geist-mono-latin.woff2",
  weight: "400 600",
  variable: "--font-code",
  display: "swap",
});

/*
 * La URL base sale de la petición para que las imágenes OG apunten al dominio
 * real (Vercel, túnel o local) y no a localhost al compartir por WhatsApp.
 */
export async function generateMetadata(): Promise<Metadata> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return {
    metadataBase: new URL(`${proto}://${host}`),
    title: {
      default: "Coti — cotizaciones en un dos por tres",
      template: "%s · Coti",
    },
    description:
      "Cotizaciones en un dos por tres: manda una foto y una nota de voz, Coti la arma con tus precios y tú la mandas por WhatsApp.",
  };
}

export const viewport: Viewport = {
  themeColor: "#f3f1eb",
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: el script de abajo pone data-sidebar antes de que React hidrate.
    <html lang="es-MX" className={cn(sans.variable, mono.variable)} suppressHydrationWarning>
      <head>
        {/* Barra lateral angosta si así la dejaste, antes de pintar: sin salto. La clave es CLAVE_BARRA de
            components/ColapsarBarra.tsx (de un módulo de cliente no se puede importar un valor aquí). */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(localStorage.getItem("coti:barra-lateral")==="rail")document.documentElement.dataset.sidebar="rail"}catch(e){}`,
          }}
        />
      </head>
      <body>
        {children}
        <Toaster />
      </body>
    </html>
  );
}
