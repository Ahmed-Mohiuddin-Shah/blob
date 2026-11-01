import Link from "next/link";
import type { ReactNode } from "react";
import { LegalRichText } from "@/components/legal-rich-text";
import type { LegalDoc } from "@/lib/legal/content";

function formatUpdated(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Shared terms / privacy layout from structured legal copy. */
export function LegalDocView({
  doc,
  related,
}: {
  doc: LegalDoc;
  related?: { href: string; label: string };
}) {
  return (
    <section className="mx-auto max-w-2xl px-5 py-12 sm:px-8 sm:py-16">
      <p className="text-xs font-bold uppercase tracking-wider text-inactive">
        Legal
      </p>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">
        {doc.title}
      </h1>
      <p className="mt-2 text-sm text-secondary">
        Last updated: {formatUpdated(doc.updatedAt)}
      </p>

      <div className="mt-10 space-y-8 text-sm leading-relaxed text-secondary">
        {doc.sections.map((section) => (
          <section key={section.heading}>
            <h2 className="text-base font-semibold text-foreground">
              {section.heading}
            </h2>
            {section.paragraphs.map((p) => (
              <p key={p.slice(0, 64)} className="mt-2">
                {linkifyRelated(p, related)}
              </p>
            ))}
          </section>
        ))}
      </div>
    </section>
  );
}

function linkifyRelated(
  text: string,
  related?: { href: string; label: string },
): ReactNode {
  if (!related) return <LegalRichText text={text} />;
  const idx = text.lastIndexOf(related.label);
  if (idx < 0) return <LegalRichText text={text} />;
  return (
    <>
      <LegalRichText text={text.slice(0, idx)} />
      <Link
        href={related.href}
        className="font-semibold text-accent-pink hover:underline"
      >
        {related.label}
      </Link>
      <LegalRichText text={text.slice(idx + related.label.length)} />
    </>
  );
}
