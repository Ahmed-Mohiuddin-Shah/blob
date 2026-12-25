import Link from "next/link";
import { ArrowLeft } from "lucide-react";

/** Up one level. Always in the same corner, so the sticker page and its loading state line up. */
export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="btn btn-quiet w-fit !pl-4">
      <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden />
      {label}
    </Link>
  );
}
