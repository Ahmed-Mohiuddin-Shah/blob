import { BackLink } from "@/components/back-link";
import { StickerLoading } from "@/components/sticker-loading";

export default function StickerDetailLoading() {
  return (
    <section className="mx-auto max-w-7xl px-5 pb-20 pt-6 sm:px-8 sm:pt-8">
      <BackLink href="/stickers" label="Stickers" />
      <StickerLoading />
    </section>
  );
}
