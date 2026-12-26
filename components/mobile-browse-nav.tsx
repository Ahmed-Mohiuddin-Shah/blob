"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Clapperboard,
  Image as ImageIcon,
  Library,
  Printer,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { LiquidMarker } from "./liquid";

const LINKS: { href: string; label: string; icon: LucideIcon | null; match: string }[] =
  [
    // No icon: the smiling sticker from the logo.
    { href: "/stickers", label: "Stickers", icon: null, match: "/stickers" },
    { href: "/posters", label: "Posters", icon: ImageIcon, match: "/posters" },
    { href: "/clips", label: "Clips", icon: Clapperboard, match: "/clips" },
    { href: "/blobbers", label: "Blobbers", icon: Sparkles, match: "/blobbers" },
    { href: "/prints", label: "Prints", icon: Printer, match: "/prints" },
    {
      href: "/collections",
      label: "Collections",
      icon: Library,
      match: "/collections",
    },
  ];

/** Persistent bottom section nav for compact widths. */
export function MobileBrowseNav() {
  const pathname = usePathname();
  if (pathname.startsWith("/auth")) {
    return null;
  }

  const current = LINKS.find((l) => pathname.startsWith(l.match))?.href ?? null;

  return (
    <nav
      className="site-browse-nav vt-tabs fixed inset-x-0 bottom-0 z-40 border-t border-divider bg-background pb-[env(safe-area-inset-bottom)] sm:hidden"
      aria-label="Browse"
    >
      <div className="relative mx-auto max-w-7xl">
      <LiquidMarker active={current} width={56} height={32} />
      <ul className="flex items-stretch justify-around px-1">
        {LINKS.map(({ href, label, icon: Icon }) => {
          const active = current === href;
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                className={`relative flex min-h-11 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-xs font-semibold ${
                  active ? "text-foreground" : "text-secondary"
                }`}
                aria-current={active ? "page" : undefined}
              >
                <span data-liquid className="flex h-8 w-14 items-center justify-center">
                  {Icon ? (
                    <Icon
                      className={`h-5 w-5 transition-colors duration-200 ${active ? "text-on-accent" : ""}`}
                      strokeWidth={1.75}
                      aria-hidden
                    />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element -- 5 KB, already sized
                    <img src="/icons/face-small.webp" alt="" width={28} height={28} />
                  )}
                </span>
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
      </div>
    </nav>
  );
}
