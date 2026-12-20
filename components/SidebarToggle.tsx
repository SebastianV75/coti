"use client";

import { useEffect, useSyncExternalStore } from "react";
import { PanelLeftCloseIcon, PanelLeftOpenIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** Narrow sidebar (icons only). The script in app/layout.tsx reads it before painting. */
const SIDEBAR_KEY = "coti:sidebar";
const html = () => document.documentElement;

function subscribe(notify: () => void) {
  const observer = new MutationObserver(notify);
  observer.observe(html(), { attributes: true, attributeFilter: ["data-sidebar"] });
  return () => observer.disconnect();
}

function toggle() {
  const narrow = html().dataset.sidebar !== "rail";
  if (narrow) html().dataset.sidebar = "rail";
  else delete html().dataset.sidebar;
  try {
    if (narrow) localStorage.setItem(SIDEBAR_KEY, "rail");
    else localStorage.removeItem(SIDEBAR_KEY);
  } catch {
    // No storage (strict private mode): it only lasts this visit.
  }
}

/** Whether the sidebar is narrow. On the server and while hydrating, wide (the CSS handles what comes before painting). */
export function useSidebarRail() {
  return useSyncExternalStore(subscribe, () => html().dataset.sidebar === "rail", () => false);
}

/** While typing in a field, "[" is text, not the shortcut. */
function isTyping(target: EventTarget | null) {
  return target instanceof HTMLElement && (target.isContentEditable || !!target.closest("input, textarea, select"));
}

/**
 * Collapses the desktop sidebar to icons only, or expands it. Shortcut: "[" (as in Linear).
 * The state lives in `<html data-sidebar="rail">` and the CSS does the rest, so nothing jumps on load.
 */
export default function SidebarToggle() {
  const narrow = useSidebarRail();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // On Spanish keyboards "[" is typed with AltGr, which Windows reports as Ctrl + Alt.
      const withModifiers = (e.ctrlKey || e.metaKey || e.altKey) && !e.getModifierState("AltGraph");
      if (e.key !== "[" || e.repeat || withModifiers || e.defaultPrevented || isTyping(e.target)) return;
      // Narrower than `xl` there is no sidebar.
      if (!window.matchMedia("(width >= 80rem)").matches) return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const text = narrow ? "Expandir la barra" : "Contraer la barra";
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost-muted"
          size="icon-sm"
          onClick={toggle}
          aria-label={text}
          aria-keyshortcuts="["
          className="hit-44 ml-auto shrink-0"
        >
          {narrow ? <PanelLeftOpenIcon /> : <PanelLeftCloseIcon />}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="right">
        {text}
        <kbd className="rounded-sm bg-background/20 px-1.5 font-mono">[</kbd>
      </TooltipContent>
    </Tooltip>
  );
}
