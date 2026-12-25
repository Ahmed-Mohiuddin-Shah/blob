import { StickerCard, type StickerCardProps } from "./sticker-card";

const PRIORITY_COUNT = 6;

export function StickerGrid({ items }: { items: StickerCardProps[] }) {
  if (items.length === 0) {
    return (
      <p className="py-16 text-center text-sm text-secondary">No stickers yet.</p>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:gap-x-6 sm:gap-y-9 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {items.map((item, i) => (
        <StickerCard
          key={(item.stickerId ?? item.href) + item.title}
          {...item}
          priority={i < PRIORITY_COUNT}
        />
      ))}
    </div>
  );
}
