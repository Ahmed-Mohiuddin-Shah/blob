"use client";

import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { usePathname } from "next/navigation";

export function FloatingBlobs({ canUpload }: { canUpload: boolean }) {
  const pathname = usePathname();
  if (pathname.startsWith("/auth") || pathname.startsWith("/upload")) return null;

  return (
    <div className="pointer-events-none fixed bottom-20 right-4 z-40 flex flex-col items-end gap-3 sm:bottom-8">
      <Link
        href="/search"
        aria-label="Search"
        className="blob-b blob-morph pointer-events-auto flex h-14 w-14 items-center justify-center bg-foreground text-background"
      >
        <Search className="h-5 w-5" strokeWidth={1.75} aria-hidden />
      </Link>
      {canUpload ? (
        <Link
          href="/upload"
          aria-label="Add"
          className="blob-a blob-morph pointer-events-auto flex h-14 w-14 items-center justify-center bg-accent-gradient text-on-accent"
        >
          <Plus className="h-5 w-5" strokeWidth={1.75} aria-hidden />
        </Link>
      ) : null}
    </div>
  );
}
