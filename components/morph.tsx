"use client";

import { ViewTransition, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { setMorphing, useMorphing } from "@/lib/morph-store";

/**
 * A card's picture. When its card is clicked it grows into the page it opens,
 * and Back shrinks it into the same card again.
 */
export function MorphSource({
  name,
  place = "grid",
  src,
  title,
  shape,
  className,
  children,
}: {
  name: string;
  /** Tells two rows on one page apart. */
  place?: string;
  src: string | null;
  title: string;
  shape: string;
  className?: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const morphing = useMorphing();
  const here = `${pathname}#${place}`;
  const mine = morphing?.name === name && morphing.place === here;

  return (
    <ViewTransition
      name={mine ? name : undefined}
      share={mine ? "morph" : "none"}
      default="none"
    >
      <div
        className={className}
        data-morph={`${name}@${here}`}
        // Capture: the name must be on the card before the link starts navigating.
        onClickCapture={() =>
          setMorphing({ name, place: here, src, title, shape })
        }
      >
        {children}
      </div>
    </ViewTransition>
  );
}

/** The picture's place on its own page. */
export function MorphTarget({
  name,
  className,
  children,
}: {
  name: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <ViewTransition name={name} share="morph" default="none">
      <div className={className} data-morph-target={name}>
        {children}
      </div>
    </ViewTransition>
  );
}
