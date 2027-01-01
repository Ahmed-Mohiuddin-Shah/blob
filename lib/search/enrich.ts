import { Prisma } from "@prisma/client";
import { getGlass } from "@/lib/glass";
import { runInEncodeLane } from "@/lib/jobs/local";
import { buildEnrichPayload } from "@/lib/jobs/payload";
import { appendProcessingLog } from "@/lib/processing-log";
import { SEARCH_META_STATUS } from "@/lib/search/constants";
import { runEnrich, type EnrichJobResult } from "@/lib/search/enrich-run";
import { draftFromEnrich, hasLiveMeta } from "@/lib/search/meta-draft";
import { getSearchMeta, updateSearchMeta } from "@/lib/search/meta-store";
import type { EnrichSubject } from "@/lib/search/prompt-defaults";

/** Save a draft only — live ai* fields stay until an admin approves. */
export async function applyEnrichResult(
  subject: EnrichSubject,
  id: bigint,
  result: EnrichJobResult,
): Promise<void> {
  await updateSearchMeta(subject, id, {
    aiMetaDraft: draftFromEnrich(result) as Prisma.InputJsonValue,
    searchMetaStatus: SEARCH_META_STATUS.pendingSearchMeta,
  });
}

/** Leave "enriching" without hiding an older draft or approved text. */
export async function recordEnrichFailure(
  subject: EnrichSubject,
  id: bigint,
  message: string,
): Promise<void> {
  const row = await getSearchMeta(subject, id);
  if (!row) return;
  await updateSearchMeta(subject, id, {
    searchMetaStatus: row.aiMetaDraft
      ? SEARCH_META_STATUS.pendingSearchMeta
      : hasLiveMeta(row)
        ? SEARCH_META_STATUS.stale
        : SEARCH_META_STATUS.none,
  });
  await appendProcessingLog({
    subjectType: subject,
    subjectId: id,
    subjectTitle: row.title,
    message: `AI caption: ${message}`,
  });
}

/** In-process fallback when no capable remote worker is online. */
export async function processEnrichLocal(
  subject: EnrichSubject,
  id: bigint,
): Promise<void> {
  await updateSearchMeta(subject, id, {
    searchMetaStatus: SEARCH_META_STATUS.enriching,
  });
  try {
    if (subject === "sticker") {
      // Older stickers may lack the stored storyboard that image search indexes.
      const { ensureStickerStoryboard } = await import(
        "@/lib/search/ensure-storyboard"
      );
      await runInEncodeLane(() => ensureStickerStoryboard(id)).catch((err) =>
        console.warn("sticker storyboard skipped:", err),
      );
    }
    const payload = await buildEnrichPayload(subject, id);
    const result = await runEnrich(
      payload,
      async (objectId) => {
        const res = await getGlass().objects.download(objectId);
        return Buffer.from(await res.arrayBuffer());
      },
      runInEncodeLane,
    );
    await applyEnrichResult(subject, id, result);
  } catch (err) {
    await recordEnrichFailure(
      subject,
      id,
      err instanceof Error ? err.message : "caption failed",
    );
    throw err;
  }
}
