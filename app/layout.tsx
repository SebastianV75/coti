import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import localFont from "next/font/local";
import { Toaster } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";
import "./globals.css";

/*
 * Geist for reading and for titles (heavy and tight, like a ticket's total).
 * Geist Mono for folios, line item figures and labels, like thermal printing.
 */
// The files live in the repo (latin subset of Google Fonts): with next/font/google the
// build downloaded them every time and, when the download failed, it was not deployed.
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
 * The base URL comes from the request so the OG images point to the real
 * domain (Vercel, tunnel or local) and not to localhost when sharing on WhatsApp.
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
    // suppressHydrationWarning: the script below sets data-sidebar before React hydrates.
    <html lang="es-MX" className={cn(sans.variable, mono.variable)} suppressHydrationWarning>
      <head>
        {/* Narrow sidebar if you left it that way, before painting: no jump. The key is SIDEBAR_KEY from
            components/SidebarToggle.tsx (a value cannot be imported here from a client module). */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(localStorage.getItem("coti:sidebar")==="rail")document.documentElement.dataset.sidebar="rail"}catch(e){}`,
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
