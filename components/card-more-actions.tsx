"use client";

import { Ellipsis, X } from "lucide-react";
import { useState, type ReactNode } from "react";

/** Touch screens only: keeps a card's second-line actions behind one button in its caption. */
export function CardMoreActions({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const Icon = open ? X : Ellipsis;
  return (
    <div className="[@media(hover:hover)]:hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={label}
        className="absolute right-0 top-1.5 flex h-11 w-11 items-center justify-center rounded-full text-foreground"
      >
        <Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden />
      </button>
      {open ? <div className="mt-2 flex gap-2">{children}</div> : null}
    </div>
  );
}
