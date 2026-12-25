"use client";

import { useSyncExternalStore } from "react";

/** The picture somebody just clicked, so the next page can continue from it. */
export type Morphing = {
  /** What it shows, e.g. `sticker-cool-cat`. Shared by the card and the page. */
  name: string;
  /** Which copy was clicked. The same sticker can be on a page twice. */
  place: string;
  src: string | null;
  title: string;
  shape: string;
};

let current: Morphing | null = null;
const listeners = new Set<() => void>();

export function setMorphing(next: Morphing | null) {
  current = next;
  for (const l of listeners) l();
}

export const getMorphing = () => current;

export function useMorphing(): Morphing | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => null,
  );
}
