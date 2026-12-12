import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Archivo, IBM_Plex_Mono } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";
import "./globals.css";

/*
 * Archivo (Omnibus-Type) con eje de ancho: normal para leer, condensada para
 * títulos y montos, como los rótulos de ferretería. Plex Mono para folios,
 * medidas y etiquetas, como una nota de remisión.
 */
const sans = Archivo({
  subsets: ["latin"],
  variable: "--font-body",
  axes: ["wdth"],
  display: "swap",
});

const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  variable: "--font-plex-mono",
  weight: ["400", "500", "600"],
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
      default: "Coti — cotizaciones que se cobran solas",
      template: "%s · Coti",
    },
    description:
      "Manda una foto y una nota de voz. Coti arma la cotización, la manda por WhatsApp y cobra el anticipo.",
  };
}

export const viewport: Viewport = {
  themeColor: "#f6f2ea",
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-MX" className={cn(sans.variable, mono.variable)}>
      <body>
        {children}
        <Toaster />
      </body>
    </html>
  );
}
