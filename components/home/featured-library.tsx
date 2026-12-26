import { SectionHeading } from "../section-heading";
import { LibraryGrid } from "../library-grid";
import type { LibraryCardProps } from "../library-card";

export function FeaturedLibrary({
  title,
  copy,
  href,
  items,
}: {
  title: string;
  copy: string;
  href: string;
  items: LibraryCardProps[];
}) {
  return (
    <section className="mx-auto max-w-7xl px-5 pb-28 sm:px-8">
      <SectionHeading title={title} href={href} link="Browse all" />
      <p className="mb-8 max-w-xl text-sm text-secondary">{copy}</p>
      <LibraryGrid items={items} empty={`No ${title.toLowerCase()} yet.`} />
    </section>
  );
}
