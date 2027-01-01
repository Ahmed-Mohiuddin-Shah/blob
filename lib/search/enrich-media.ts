import { isVisionImageMime } from "@/lib/search/vision-image";
import { MEDIA_KIND } from "@/lib/stickers";

const STILL_KIND_ORDER = [
  MEDIA_KIND.thumbnail,
  MEDIA_KIND.image,
  MEDIA_KIND.chat,
] as const;

/** Still preview for vision — image mime only; never raw mp4/video. */
export function pickSearchEnrichMedia<
  T extends { kind: string; mimeType?: string | null },
>(media: T[]): T | null {
  for (const kind of STILL_KIND_ORDER) {
    const hit = media.find(
      (m) => m.kind === kind && isVisionImageMime(m.mimeType),
    );
    if (hit) return hit;
  }
  for (const kind of STILL_KIND_ORDER) {
    const hit = media.find(
      (m) =>
        m.kind === kind &&
        (m.mimeType == null || !String(m.mimeType).startsWith("video/")),
    );
    if (hit) return hit;
  }
  return null;
}
