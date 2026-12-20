"use client";

import { PlusIcon } from "lucide-react";
import AppLink from "@/components/AppLink";
import Logo from "@/components/Logo";
import NavTabs, { RailTooltip } from "@/components/NavTabs";
import SidebarToggle from "@/components/SidebarToggle";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";

/**
 * Desktop sidebar (from `xl`, part of `TopBar`): logo, "Nueva cotización", the sections and the
 * account at the bottom. Fixed and full height; wide or narrow (icons only, see `SidebarToggle`).
 * Its width and the space the body leaves for it come from --sidebar-width in globals.css. What
 * hides when it narrows carries `data-rail-hidden`, and each icon says its name with a tooltip
 * that only appears when narrow.
 */
export default function Sidebar({
  items,
  active,
  cta,
  business,
}: {
  items: React.ComponentProps<typeof NavTabs>["items"];
  active?: string;
  cta: "primary" | "quiet";
  business: { name: string; contactName?: string; initials: string };
}) {
  return (
    // No hoverable content: the name goes away as soon as the pointer leaves the icon, not when it moves again.
    <TooltipProvider delayDuration={150} disableHoverableContent>
      <div
        data-slot="sidebar"
        className="fixed inset-y-0 left-0 hidden flex-col gap-4 overflow-x-hidden border-r-[1.5px] border-dashed border-cut bg-background px-3 pt-4 pb-3 xl:flex"
      >
        <div className="flex h-11 items-center">
          <AppLink
            href="/"
            aria-label="Coti, inicio"
            data-rail-hidden=""
            className="flex h-11 min-w-0 items-center overflow-hidden rounded-lg"
          >
            {/* Margin and not padding on the link: it shrinks to zero and the button stays centered in the narrow bar. */}
            <Logo className="mx-3" />
          </AppLink>
          <SidebarToggle />
        </div>
        {/* On /nueva it is marked as the current screen, without blue: there the blue is generating. */}
        <RailTooltip text="Nueva cotización">
          <Button
            asChild
            size="sm"
            variant={cta === "primary" && active !== "newQuote" ? "default" : "outline"}
            className="hit-44 w-full justify-start"
          >
            <AppLink href="/nueva" aria-current={active === "newQuote" ? "page" : undefined}>
              <PlusIcon data-icon="inline-start" strokeWidth={2.5} />
              <span data-rail-hidden="" className="min-w-0 overflow-hidden">
                Nueva cotización
              </span>
            </AppLink>
          </Button>
        </RailTooltip>
        <NavTabs items={items} active={active} vertical className="flex flex-col gap-1" />
        {/* The account at the bottom, after the cut line: it leads to their details and to signing out. */}
        <div className="mt-auto border-t-[1.5px] border-dashed border-cut pt-3">
          <RailTooltip text="Mi negocio">
            <AppLink
              href="/negocio"
              className="ph-mask flex h-14 min-w-0 items-center gap-2.5 overflow-hidden rounded-lg px-1 transition-colors duration-150 hover:bg-muted"
            >
              <span className="sr-only">Mi negocio</span>
              <Avatar aria-hidden>
                <AvatarFallback className="bg-primary-soft text-xs font-semibold text-primary-soft-foreground">
                  {business.initials}
                </AvatarFallback>
              </Avatar>
              <span data-rail-hidden="" className="flex min-w-0 flex-col leading-tight">
                <span className="truncate type-micro font-semibold text-foreground">{business.name}</span>
                {business.contactName && (
                  <span className="truncate type-micro text-muted-foreground">{business.contactName}</span>
                )}
              </span>
            </AppLink>
          </RailTooltip>
        </div>
      </div>
    </TooltipProvider>
  );
}
