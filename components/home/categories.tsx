"use client";

import Link from "next/link";
import { useState } from "react";
import { LiquidMarker } from "../liquid";
import { SectionHeading } from "../section-heading";

export type CategoryItem = { name: string; slug: string };

/** The categories as one huge line of type. A liquid blob follows the pointer from word to word. */
export function Categories({ categories }: { categories: CategoryItem[] }) {
  const [on, setOn] = useState<string | null>(null);
  if (categories.length === 0) return null;

  return (
    <section className="mx-auto max-w-7xl px-5 pb-28 sm:px-8">
      <SectionHeading title="Browse the blob" href="/stickers" link="All stickers" />
      <div className="relative -mx-3 sm:-mx-6" onPointerLeave={() => setOn(null)}>
        <LiquidMarker active={on} />
        <ul className="flex flex-wrap">
          {categories.map((c) => (
            <li key={c.slug}>
              <Link
                href={`/stickers?category=${encodeURIComponent(c.slug)}`}
                data-active={on === c.slug}
                onPointerEnter={(e) => {
                  if (e.pointerType === "mouse") setOn(c.slug);
                }}
                onFocus={() => setOn(c.slug)}
                onBlur={() => setOn(null)}
                className={`relative block px-3 pb-[0.12em] text-[clamp(3rem,9vw,7.5rem)] font-light lowercase leading-[1.05] tracking-[-0.045em] transition-colors duration-200 sm:px-6 ${
                  on === c.slug ? "text-on-accent" : ""
                }`}
              >
                {c.name}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
