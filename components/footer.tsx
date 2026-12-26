import Link from "next/link";
import { Logo } from "./logo";

export function Footer() {
  return (
    <footer className="site-footer border-t border-divider">
      <div className="mx-auto flex max-w-7xl flex-col gap-5 px-5 py-8 text-sm text-secondary sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <div className="flex items-center gap-2">
          <Logo size="xs" />
        </div>

        <div className="flex flex-wrap gap-x-5 gap-y-1">
          <Link href="/about" className="inline-flex min-h-11 items-center transition-colors hover:text-foreground">
            About
          </Link>
          <Link href="/stickers" className="inline-flex min-h-11 items-center transition-colors hover:text-foreground">
            Stickers
          </Link>
          <Link href="/posters" className="inline-flex min-h-11 items-center transition-colors hover:text-foreground">
            Posters
          </Link>
          <Link href="/clips" className="inline-flex min-h-11 items-center transition-colors hover:text-foreground">
            Clips
          </Link>
          <Link href="/blobbers" className="inline-flex min-h-11 items-center transition-colors hover:text-foreground">
            Blobbers
          </Link>
          <Link href="/prints" className="inline-flex min-h-11 items-center transition-colors hover:text-foreground">
            Prints
          </Link>
          <Link href="/collections" className="inline-flex min-h-11 items-center transition-colors hover:text-foreground">
            Collections
          </Link>
          <Link href="/terms" className="inline-flex min-h-11 items-center transition-colors hover:text-foreground">
            Terms
          </Link>
          <Link href="/privacy" className="inline-flex min-h-11 items-center transition-colors hover:text-foreground">
            Privacy
          </Link>
        </div>

        <p className="text-xs text-inactive">Made of pixels and questionable decisions.</p>
      </div>
    </footer>
  );
}
