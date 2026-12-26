"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LiquidMarker } from "./liquid";

const LINKS = [
  { href: "/stickers", label: "Stickers" },
  { href: "/posters", label: "Posters" },
  { href: "/clips", label: "Clips" },
  { href: "/blobbers", label: "Blobbers" },
  { href: "/prints", label: "Prints" },
  { href: "/collections", label: "Collections" },
] as const;

/** Desktop header links only — mobile uses MobileBrowseNav. */
export function HeaderNavLinks() {
  const pathname = usePathname();
  const active = LINKS.find((l) => pathname.startsWith(l.href))?.href ?? null;

  return (
    <div className="relative hidden items-center gap-1 text-sm font-semibold sm:flex">
      <LiquidMarker active={active} />
      {LINKS.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          aria-current={active === href ? "page" : undefined}
          className={`relative flex min-h-11 items-center px-4 transition-colors duration-200 lg:px-5 ${
            active === href
              ? "text-on-accent"
              : "text-secondary hover:text-foreground"
          }`}
        >
          {label}
        </Link>
      ))}
    </div>
  );
}
