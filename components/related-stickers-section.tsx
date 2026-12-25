import { StickerCard, type StickerCardProps } from "@/components/sticker-card";
import { StickerCardSkeleton } from "@/components/skeleton";
import { blobberPublicHref } from "@/lib/blobbers";
import { prisma } from "@/lib/prisma";
import { relatedStickers } from "@/lib/search/query";
import {
  MEDIA_ASSET_STATUS,
  stickerTypeFromKinds,
  videoHasAudio,
} from "@/lib/stickers";

async function loadRelatedCards(stickerId: bigint): Promise<StickerCardProps[]> {
  const hits = (await relatedStickers(stickerId, 5)).slice(0, 5);
  const ids = hits
    .map((h) => {
      try {
        return BigInt(h.id);
      } catch {
        return null;
      }
    })
    .filter((x): x is bigint => x != null);
  if (!ids.length) return [];

  const rows = await prisma.sticker.findMany({
    where: { id: { in: ids } },
    include: {
      blobber: { select: { id: true, displayName: true, slug: true } },
      createdBy: { select: { displayName: true, username: true } },
      media: {
        where: { status: MEDIA_ASSET_STATUS.ready },
        select: { kind: true, hasAudio: true, status: true, mimeType: true },
      },
    },
  });
  const byId = new Map(rows.map((r) => [r.id.toString(), r]));
  return ids
    .map((id) => byId.get(id.toString()))
    .filter((r): r is NonNullable<typeof r> => !!r)
    .map((r) => {
      const type = stickerTypeFromKinds(r.media.map((m) => m.kind));
      return {
        title: r.title,
        author:
          r.blobber?.displayName ||
          r.createdBy.displayName ||
          r.createdBy.username,
        blobberHref: r.blobber ? blobberPublicHref(r.blobber) : null,
        type,
        href: `/stickers/${r.slug}`,
        thumbUrl: `/api/stickers/${r.id}/media/thumbnail`,
        stickerId: r.id.toString(),
        hasAudio: type === "VIDEO" ? videoHasAudio(r.media) : null,
      };
    });
}

/** Meili hybrid related — streamed after detail shell via Suspense. */
export async function RelatedStickersSection({
  stickerId,
}: {
  stickerId: bigint;
}) {
  const relatedCards = await loadRelatedCards(stickerId);
  if (!relatedCards.length) return null;

  return (
    <div className="mt-20">
      <h2 className="section-title">
        more like this
      </h2>
      <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-5">
        {relatedCards.map((item) => (
          <StickerCard key={item.stickerId ?? item.href} {...item} place="related" />
        ))}
      </div>
    </div>
  );
}

export function RelatedStickersFallback() {
  return (
    <div className="mt-20" aria-busy="true" aria-label="Loading related stickers">
      <h2 className="section-title">
        more like this
      </h2>
      <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <StickerCardSkeleton key={i} index={i} />
        ))}
      </div>
    </div>
  );
}
