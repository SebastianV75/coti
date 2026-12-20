"use client";

import { useEffect, useRef, useState } from "react";
import { useSidebarRail } from "@/components/SidebarToggle";
import type HoverTipContent from "@/components/HoverTipContent";

const DELAY_MS = 150;

/**
 * Tooltip to the right of a sidebar control. Radix and its positioning weigh 20 KB that every phone
 * downloaded for a sidebar it never shows, so they are requested on the first hover or focus.
 * The text only repeats the control's accessible name: if the download fails, nothing is missing.
 */
export default function HoverTip({
  content,
  disabled = false,
  children,
}: {
  content: React.ReactNode;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [Content, setContent] = useState<typeof HoverTipContent | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const show = (el: Element, delay: number) => {
    if (disabled) return;
    if (!Content) import("@/components/HoverTipContent").then((m) => setContent(() => m.default), () => {});
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setAnchor(el.getBoundingClientRect()), delay);
  };
  const hide = () => {
    clearTimeout(timer.current);
    setAnchor(null);
  };

  return (
    // No box of its own: the control stays a direct child in the sidebar's layout.
    <span
      className="contents"
      onPointerEnter={(e) => e.pointerType !== "touch" && e.currentTarget.firstElementChild && show(e.currentTarget.firstElementChild, DELAY_MS)}
      onPointerLeave={hide}
      onPointerDown={hide}
      onFocus={(e) => e.target.matches(":focus-visible") && show(e.target, 0)}
      onBlur={hide}
    >
      {children}
      {Content && anchor && !disabled && (
        <Content anchor={anchor} onClose={hide}>
          {content}
        </Content>
      )}
    </span>
  );
}

/** Name of an icon in the narrow sidebar. With the wide sidebar the name already shows, so it does not appear. */
export function RailTooltip({ text, children }: { text: string; children: React.ReactNode }) {
  return (
    <HoverTip content={text} disabled={!useSidebarRail()}>
      {children}
    </HoverTip>
  );
}
