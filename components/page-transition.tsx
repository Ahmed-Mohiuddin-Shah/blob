"use client";

import {
  ViewTransition,
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { getMorphing } from "@/lib/morph-store";
import { navDirection, pageKey } from "@/lib/nav-direction";

/** Resolves once React has put the next page on screen. */
let committed: (() => void) | null = null;

/**
 * React changes pages at once, without its view transition, when the browser's
 * own Back or Forward was used. This runs the same transition around that change.
 */
function useBackTransition() {
  useEffect(() => {
    if (!document.startViewTransition) return;
    let replaying = false;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");

    const name = (el: HTMLElement | null, value: string, kind: string) => {
      if (!el) return () => {};
      el.style.setProperty("view-transition-name", value);
      el.style.setProperty("view-transition-class", kind);
      return () => {
        el.style.removeProperty("view-transition-name");
        el.style.removeProperty("view-transition-class");
      };
    };
    const nameAll = () => {
      const m = getMorphing();
      const undo = [name(document.querySelector("[data-page]"), "page", "page")];
      if (m) {
        // The picture's own page, or the card it was opened from.
        const el =
          document.querySelector<HTMLElement>(
            `[data-morph-target="${CSS.escape(m.name)}"]`,
          ) ??
          document.querySelector<HTMLElement>(
            `[data-morph="${CSS.escape(`${m.name}@${m.place}`)}"]`,
          );
        const box = el?.getBoundingClientRect();
        if (box && box.bottom > 0 && box.top < innerHeight) {
          undo.push(name(el, m.name, "morph"));
        }
      }
      return () => undo.forEach((u) => u());
    };

    const onPop = (e: PopStateEvent) => {
      if (replaying || reduced.matches || document.hidden) return;
      e.stopImmediatePropagation();
      let undo = nameAll();
      const transition = document.startViewTransition(async () => {
        undo();
        const done = new Promise<void>((resolve) => {
          committed = resolve;
          // Same page with another query, or a slow one: don't hold the screen.
          setTimeout(resolve, 250);
        });
        replaying = true;
        window.dispatchEvent(new PopStateEvent("popstate", { state: e.state }));
        replaying = false;
        await done;
        committed = null;
        undo = nameAll();
      });
      transition.ready.catch(() => {});
      transition.finished.finally(() => undo());
    };
    window.addEventListener("popstate", onPop, true);
    return () => window.removeEventListener("popstate", onPop, true);
  }, []);
}

/** Every page change goes through here. Browsers without support switch at once. */
export function PageTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const last = useRef(pathname);
  useBackTransition();

  useLayoutEffect(() => {
    if (last.current !== pathname) {
      document.documentElement.dataset.nav = navDirection(last.current, pathname);
      last.current = pathname;
    }
    committed?.();
  }, [pathname]);

  return (
    <ViewTransition key={pageKey(pathname)} enter="page" exit="page" default="none">
      <div data-page>{children}</div>
    </ViewTransition>
  );
}
