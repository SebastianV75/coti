import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Coti — cotizaciones que se cobran solas",
  description:
    "Manda una foto y una nota de voz. Coti arma la cotización, la manda por WhatsApp y cobra el anticipo.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
