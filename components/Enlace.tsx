"use client";

import Link, { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { timingFree, request } from "@/lib/client/precarga";

/**
 * Enlace entre pantallas de la app. Las páginas se arman en cada petición, así que sin esto
 * la pantalla se quedaba quieta lo que tarda la red:
 * - pide la página desde que el dedo toca (o el puntero pasa encima), antes de soltar;
 * - mientras llega, marca `data-pendiente` y la barra de arriba muestra que está cargando
 *   (globals.css).
 * `pronto` la pide al terminar de pintar, para los destinos más probables.
 */
export default function AppLink({
  href,
  soon = false,
  children,
  onMouseEnter,
  onTouchStart,
  ...props
}: Omit<React.ComponentProps<typeof Link>, "href" | "prefetch"> & { href: string; soon?: boolean }) {
  const router = useRouter();
  useEffect(() => (soon ? timingFree(() => request(router, href)) : undefined), [soon, href, router]);

  return (
    <Link
      href={href}
      prefetch={false}
      onMouseEnter={(e) => {
        onMouseEnter?.(e);
        request(router, href);
      }}
      onTouchStart={(e) => {
        onTouchStart?.(e);
        request(router, href);
      }}
      {...props}
    >
      {children}
      <Pending />
    </Link>
  );
}

function Pending() {
  const { pending } = useLinkStatus();
  return pending ? <span hidden data-pendiente="" /> : null;
}
