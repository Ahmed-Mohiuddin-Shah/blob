import Link from "next/link";
import { SectionHeading } from "../section-heading";
import { StickerCard, type StickerCardProps } from "../sticker-card";

/** Real stickers, big. The first one leads; the rest gather around it. */
export function Featured({ stickers }: { stickers: StickerCardProps[] }) {
  const [lead, ...rest] = stickers;
  return (
    <section className="mx-auto max-w-7xl px-5 pb-28 sm:px-8">
      <SectionHeading title="Featured stickers" href="/stickers" link="Browse all" />
      {!lead ? (
        <p className="py-8 text-sm text-secondary">
          No public stickers yet.{" "}
          <Link href="/stickers" className="font-semibold text-pink-text hover:underline">
            Browse the library
          </Link>
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-x-5 gap-y-8 sm:gap-x-8 lg:grid-cols-5 lg:gap-x-8 lg:gap-y-10">
          <div className="col-span-2 row-span-2">
            <StickerCard {...lead} place="featured" priority />
          </div>
          {rest.map((s, i) => (
            <StickerCard key={s.href} {...s} place="featured" priority={i < 2} />
          ))}
        </div>
      )}
    </section>
  );
}
