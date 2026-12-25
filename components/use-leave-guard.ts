"use client";

import { useEffect, useRef } from "react";

const MESSAGE = "Leave without saving? Your changes will be lost.";

/**
 * Ask before unsaved work is lost: in-site links, the back button, closing the tab.
 * Returns the same question for buttons that leave by themselves.
 */
export function useLeaveGuard(dirty: boolean): () => boolean {
  const state = useRef({ dirty: false, armed: false });

  useEffect(() => {
    const s = state.current;
    s.dirty = dirty;
    if (dirty && !s.armed) {
      // An extra entry for the same page, so "back" can be asked about before it leaves.
      s.armed = true;
      window.history.pushState(window.history.state, "", window.location.href);
    }
  }, [dirty]);

  useEffect(() => {
    const s = state.current;
    const onUnload = (e: BeforeUnloadEvent) => {
      if (s.dirty) e.preventDefault();
    };
    const onClick = (e: MouseEvent) => {
      if (!s.dirty || e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank") return;
      // Other sites go through the browser's own question above.
      if (link.origin !== window.location.origin) return;
      if (window.confirm(MESSAGE)) {
        s.dirty = false;
      } else {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    const onPop = () => {
      if (!s.armed) return;
      if (!s.dirty || window.confirm(MESSAGE)) {
        s.armed = false;
        s.dirty = false;
        window.history.back();
      } else {
        window.history.pushState(window.history.state, "", window.location.href);
      }
    };
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPop);
    };
  }, []);

  return () => {
    if (!state.current.dirty) return true;
    if (!window.confirm(MESSAGE)) return false;
    state.current.dirty = false;
    return true;
  };
}
