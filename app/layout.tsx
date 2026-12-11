import type { Metadata, Viewport } from "next";
import { Fraunces, Instrument_Sans } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";
import "./globals.css";

const body = Instrument_Sans({
  subsets: ["latin"],
  variable: "--font-body",
  display: "swap",
});

const serif = Fraunces({
  subsets: ["latin"],
  variable: "--font-serif",
  axes: ["opsz"],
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
    <html lang="es" className={cn(body.variable, serif.variable)}>
      <body>
        {children}
        <Toaster />
      </body>
    </html>
  );
}
