import { MEILI_INDEX } from "@/lib/meili/indexes";
import type { FederatedHit } from "@/lib/search/query";

export type SimilarStickerItem = {
  id: string;
  slug: string;
  title: string;
  thumbUrl: string;
};

/** Drop non-stickers + self, cap at `limit`. */
export function pickSimilarStickerItems(
  hits: FederatedHit[],
  selfId: string,
  limit = 5,
): SimilarStickerItem[] {
  const out: SimilarStickerItem[] = [];
  for (const h of hits) {
    if (h.index !== MEILI_INDEX.stickers) continue;
    if (h.id === selfId) continue;
    if (!h.slug) continue;
    out.push({
      id: h.id,
      slug: String(h.slug),
      title: String(h.title ?? h.slug),
      thumbUrl: `/api/stickers/${h.id}/media/thumbnail`,
    });
    if (out.length >= limit) break;
  }
  return out;
}
