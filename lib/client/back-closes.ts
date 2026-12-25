"use client";

import { useEffect, useRef, useState } from "react";

/*
 * "Atrás" closes the open sheet or confirmation instead of leaving the page. Each one adds a step to the browser
 * history, with the same address, and closing it any other way takes that step back.
 * `instrumentation-client.ts` loads this before the page: its listener has to go before the one of Next.
 */

/** How to close what is open, from the bottom up. */
const open: (() => void)[] = [];
/** Steps of ours up to where the history is now. Each one carries its number in `history.state.sheet`. */
let depth = 0;
/** Address they were added on. */
let page = "";
/** `history.go` is not immediate: nothing else moves until it arrives. */
let moving = false;
/** A change of page that waits for our steps to be taken back, so that it does not end up on top of them. */
let leaving: { how: "pushState" | "replaceState"; args: Parameters<History["pushState"]> } | null = null;

let addStep: History["pushState"];

function goBack() {
  if (moving) return;
  moving = true;
  history.go((leaving ? 0 : open.length) - depth);
}

/** Leaves as many steps as there are things open. */
function match() {
  if (moving) return;
  if (depth > open.length) return goBack();
  while (depth < open.length) {
    page = location.href;
    addStep({ ...history.state, sheet: ++depth }, "");
  }
}

function onPopState(e: PopStateEvent) {
  const before = depth;
  const ours = moving;
  moving = false;
  depth = e.state?.sheet ?? 0;
  // Same page: Next has nothing to load. If it knew, it would put back the data from before saving.
  if (before > 0 && location.href === page) e.stopImmediatePropagation();
  page = location.href;
  if (leaving) {
    const { how, args } = leaving;
    leaving = null;
    history[how](...args);
    return;
  }
  if (!ours) while (open.length > depth) open.pop()!();
  match();
}

if (typeof window !== "undefined" && typeof history !== "undefined") {
  addStep = history.pushState.bind(history);
  const replace = history.replaceState.bind(history);
  const samePage = (url?: string | URL | null) => !url || new URL(url, location.href).href === location.href;

  history.pushState = (...args) => {
    if (depth === 0) return addStep(...args);
    leaving = { how: "pushState", args };
    goBack();
  };
  history.replaceState = (data, unused, url) => {
    if (depth === 0) return replace(data, unused, url);
    // Next writes the state again on every refresh, without our number.
    if (samePage(url)) return replace({ ...data, sheet: depth }, unused, url);
    leaving = { how: leaving?.how ?? "replaceState", args: [data, unused, url] };
    goBack();
  };
  window.addEventListener("popstate", onPopState, true);

  // Reloaded with a sheet open: it is no longer there, but its step is.
  depth = history.state?.sheet ?? 0;
  page = location.href;
  if (depth > 0) {
    if (document.readyState === "complete") match();
    else window.addEventListener("load", match, { once: true });
  }
}

type Props = { open?: boolean; defaultOpen?: boolean; onOpenChange?: (open: boolean) => void };

/** `open` and `onOpenChange` for the root of a Radix dialog, controlled or not. */
export function useBackCloses({ open: controlled, defaultOpen = false, onOpenChange }: Props) {
  const [own, setOwn] = useState(defaultOpen);
  const isOpen = controlled ?? own;
  const change = (next: boolean) => {
    setOwn(next);
    onOpenChange?.(next);
  };
  const latest = useRef(change);
  useEffect(() => {
    latest.current = change;
  });
  useEffect(() => {
    if (!isOpen) return;
    const close = () => latest.current(false);
    open.push(close);
    // Afterwards, so that one that closes while another opens, or two that close together, are a single move.
    void Promise.resolve().then(match);
    return () => {
      const i = open.indexOf(close);
      if (i >= 0) open.splice(i, 1);
      void Promise.resolve().then(match);
    };
  }, [isOpen]);
  return { open: isOpen, onOpenChange: change };
}
