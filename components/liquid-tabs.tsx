"use client";

import Link from "next/link";
import { LiquidMarker } from "./liquid";

export type LiquidTab = { key: string; label: string; href?: string };

/** One choice out of a few. The blob flows from the old one to the new one. */
export function LiquidTabs({
  id,
  tabs,
  active,
  onSelect,
  label,
  className = "",
}: {
  /** Remembers where the blob was when the page redraws the row. */
  id: string;
  tabs: LiquidTab[];
  active: string;
  onSelect?: (key: string) => void;
  label: string;
  className?: string;
}) {
  return (
    <nav
      aria-label={label}
      className={`relative -ml-4 flex flex-wrap items-center text-sm font-semibold ${className}`}
    >
      <LiquidMarker id={id} active={active} />
      {tabs.map((t) => {
        const on = t.key === active;
        const look = `relative inline-flex min-h-11 items-center px-4 transition-colors duration-200 ${
          on ? "text-on-accent" : "text-secondary hover:text-foreground"
        }`;
        return t.href ? (
          <Link
            key={t.key}
            href={t.href}
            scroll={false}
            aria-current={on ? "page" : undefined}
            className={look}
          >
            {t.label}
          </Link>
        ) : (
          <button
            key={t.key}
            type="button"
            aria-pressed={on}
            data-active={on}
            onClick={() => onSelect?.(t.key)}
            className={look}
          >
            {t.label}
          </button>
        );
      })}
    </nav>
  );
}
