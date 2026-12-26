import { LibraryCard, type LibraryCardProps } from "./library-card";

export function LibraryGrid({
  items,
  empty = "Nothing here yet.",
}: {
  items: LibraryCardProps[];
  empty?: string;
}) {
  if (!items.length) {
    return <p className="py-16 text-center text-sm text-secondary">{empty}</p>;
  }
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:gap-x-6 sm:gap-y-9 md:grid-cols-3 lg:grid-cols-4">
      {items.map((item) => (
        <LibraryCard key={`${item.subjectType}-${item.id}`} {...item} />
      ))}
    </div>
  );
}
