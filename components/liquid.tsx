"use client";

import { useEffect, useLayoutEffect, useRef, type CSSProperties } from "react";

/** The filter every liquid effect uses. Rendered once, in the root layout. */
export function GooFilter() {
  return (
    <svg className="absolute h-0 w-0" aria-hidden focusable="false">
      <filter id="goo" colorInterpolationFilters="sRGB">
        <feGaussianBlur in="SourceGraphic" stdDeviation="7" result="blur" />
        <feColorMatrix
          in="blur"
          values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -9"
        />
      </filter>
    </svg>
  );
}

const DROPS = [
  { duration: 260, scale: 1 },
  { duration: 420, scale: 0.86 },
  { duration: 560, scale: 0.66 },
];

type Place = { x: number; y: number; w: number; h: number };
const lastPlace = new Map<string, Place>();

/**
 * The coloured blob behind the active item of a row. When `active` changes it
 * pulls away from the old item, stretches across and merges into the new one.
 *
 * Sits inside a `relative` parent, behind items that mark the active one with
 * `aria-current` or `data-active`.
 */
export function LiquidMarker({
  id,
  active,
  width,
  height,
  padX = 0,
}: {
  /** Set it when navigating redraws the whole row, so the blob still flows. */
  id?: string;
  active: string | null;
  /** Fixed size. Without one the blob takes the item's own size. */
  width?: number;
  height?: number;
  padX?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);

  useLayoutEffect(() => {
    const el = ref.current;
    const row = el?.parentElement;
    if (!el || !row) return;

    const place = () => {
      const item = row.querySelector<HTMLElement>(
        '[aria-current="page"], [aria-current="true"], [data-active="true"]',
      );
      if (!item) {
        el.style.opacity = "0";
        el.dataset.on = "";
        placed.current = false;
        return;
      }
      const target = item.querySelector<HTMLElement>("[data-liquid]") ?? item;
      const box = target.getBoundingClientRect();
      const from = row.getBoundingClientRect();
      const w = width ?? box.width + padX * 2;
      const h = height ?? box.height;
      const x = box.left - from.left + row.scrollLeft + (box.width - w) / 2;
      const y = box.top - from.top + row.scrollTop + (box.height - h) / 2;
      el.style.opacity = "1";
      el.dataset.on = "";
      const before = id ? lastPlace.get(id) : undefined;
      if (!placed.current && before) {
        move(el, before, false);
        void el.offsetWidth;
        placed.current = true;
      }
      const next = { x, y, w, h };
      move(el, next, placed.current);
      if (id) lastPlace.set(id, next);
      placed.current = true;
    };

    place();
    const observer = new ResizeObserver(place);
    observer.observe(row);
    return () => observer.disconnect();
  }, [id, active, width, height, padX]);

  return (
    <span ref={ref} className="liquid" style={{ opacity: 0 }} aria-hidden>
      {DROPS.map((d) => (
        <span
          key={d.duration}
          className="liquid-drop blob-a motion-reduce:!transition-none"
        />
      ))}
    </span>
  );
}

function move(el: HTMLElement, { x, y, w, h }: Place, flow: boolean) {
  for (const [i, drop] of [...el.children].entries()) {
    const { duration, scale } = DROPS[i]!;
    const d = drop as HTMLElement;
    d.style.transition = flow
      ? `transform ${duration}ms cubic-bezier(.5,.05,.2,1), width ${duration}ms, height ${duration}ms`
      : "none";
    d.style.width = `${w}px`;
    d.style.height = `${h}px`;
    d.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
  }
}

/** Drops circling and merging, for waits with nothing better to show. */
export function LiquidSpinner({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" className="flex justify-center py-12">
      <div className="liquid-ring" aria-hidden>
        <span />
        <span />
        <span />
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}

/** Drops that leave a button and are pulled back in. Remount with a new `key` to play. */
export function LiquidBurst({ onDone }: { onDone?: () => void }) {
  useEffect(() => {
    const t = setTimeout(() => onDone?.(), 640);
    return () => clearTimeout(t);
  }, [onDone]);
  return (
    <span className="liquid liquid-burst" aria-hidden>
      {[0, 1, 2, 3, 4].map((i) => {
        const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
        return (
          <span
            key={i}
            style={
              {
                "--dx": `${Math.cos(a) * 1.9}rem`,
                "--dy": `${Math.sin(a) * 1.9}rem`,
              } as CSSProperties
            }
          />
        );
      })}
    </span>
  );
}
