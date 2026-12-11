import type { Metadata, Viewport } from "next";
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

export const metadata: Metadata = {
  title: "Coti — cotizaciones que se cobran solas",
  description:
    "Manda una foto y una nota de voz. Coti arma la cotización, la manda por WhatsApp y cobra el anticipo.",
};

export const viewport: Viewport = {
  themeColor: "#f6f2ea",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={cn(sans.variable, mono.variable)}>
      <body>
        {children}
        <Toaster />
      </body>
    </html>
  );
}
