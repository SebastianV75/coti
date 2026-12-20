"use client";

import Link, { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { markPending } from "@/lib/client/pending";
import { saveData, timingFree, request } from "@/lib/client/prefetch";

/**
 * Link between app screens. Pages are built on each request, so without this
 * the screen stayed still for as long as the network took:
 * - it requests the page from the moment the finger touches (or the pointer passes over), before release;
 * - while it arrives, it sets `data-pending` and the top bar shows that it is loading
 *   (globals.css); if it takes longer, its shape appears (components/ScreenSkeleton.tsx).
 * `soon` requests it after painting finishes, for the most likely destinations, unless the person
 * asked to use less data.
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
  useEffect(() => (soon && !saveData() ? timingFree(() => request(router, href)) : undefined), [soon, href, router]);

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
      <Pending href={href} />
    </Link>
  );
}

function Pending({ href }: { href: string }) {
  const { pending } = useLinkStatus();
  useEffect(() => (pending ? markPending(href) : undefined), [pending, href]);
  return pending ? <span hidden data-pending="" /> : null;
}
