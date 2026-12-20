"use client";

import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

/** The open tooltip of components/HoverTip.tsx, which downloads it separately. */
export default function HoverTipContent({
  anchor,
  onClose,
  children,
}: {
  anchor: DOMRect;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    // No hoverable content: the name goes away as soon as the pointer leaves the control, not when it moves again.
    <TooltipProvider disableHoverableContent>
      <Tooltip open onOpenChange={(open) => !open && onClose()}>
        <TooltipTrigger asChild>
          <span
            aria-hidden
            className="pointer-events-none fixed"
            style={{ left: anchor.left, top: anchor.top, width: anchor.width, height: anchor.height }}
          />
        </TooltipTrigger>
        <TooltipContent side="right">{children}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
