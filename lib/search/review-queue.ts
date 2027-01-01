/** The admin queue of AI drafts waiting for review. */
import type { SearchMetaItem } from "@/components/search-meta-moderation-list";
import { prisma } from "@/lib/prisma";
import { SEARCH_META_STATUS } from "@/lib/search/constants";
import { parseAiMetaDraft, parseVisualTags } from "@/lib/search/meta-draft";
import {
  countSearchMeta,
  ENRICH_SUBJECTS,
  listSearchMeta,
  parseEnrichSubject,
} from "@/lib/search/meta-store";
import type { EnrichSubject } from "@/lib/search/prompt-defaults";

const PAGE_SIZE = 20;
const waiting = { searchMetaStatus: SEARCH_META_STATUS.pendingSearchMeta };

async function countByType(): Promise<Record<EnrichSubject, number>> {
  const counts = { sticker: 0, poster: 0, clip: 0, post: 0 };
  await Promise.all(
    ENRICH_SUBJECTS.map(async (s) => {
      counts[s] = await countSearchMeta(s, waiting);
    }),
  );
  return counts;
}

export async function countPendingReview(): Promise<number> {
  return Object.values(await countByType()).reduce((a, b) => a + b, 0);
}

/** Thumbnail address per item. A post uses its first slide. */
async function thumbs(
  subject: EnrichSubject,
  ids: bigint[],
): Promise<Map<bigint, string>> {
  if (subject !== "post") {
    return new Map(
      ids.map((id) => [id, `/api/${subject}s/${id}/media/thumbnail`]),
    );
  }
  const covers = await prisma.postSlide.findMany({
    where: { postId: { in: ids } },
    orderBy: { sortOrder: "asc" },
    distinct: ["postId"],
    select: { id: true, postId: true },
  });
  return new Map(
    covers.map((c) => [
      c.postId,
      `/api/posts/${c.postId}/slides/${c.id}/media/thumbnail`,
    ]),
  );
}

/** One page of one type, oldest first. Defaults to a type that has work. */
export async function loadSearchMetaReview(params: {
  meta?: string;
  page?: string;
}): Promise<{
  subject: EnrichSubject;
  counts: Record<EnrichSubject, number>;
  page: number;
  pages: number;
  items: SearchMetaItem[];
}> {
  const counts = await countByType();
  const subject =
    parseEnrichSubject(params.meta) ??
    ENRICH_SUBJECTS.find((s) => counts[s] > 0) ??
    "sticker";
  const pages = Math.max(1, Math.ceil(counts[subject] / PAGE_SIZE));
  // Approving the last item of the last page must not strand the reviewer.
  const page = Math.min(pages, Math.max(1, Math.floor(Number(params.page)) || 1));

  const rows = await listSearchMeta(subject, waiting, {
    take: PAGE_SIZE,
    skip: (page - 1) * PAGE_SIZE,
    orderBy: { updatedAt: "asc" },
  });
  const thumbById = await thumbs(
    subject,
    rows.map((r) => r.id),
  );

  return {
    subject,
    counts,
    page,
    pages,
    items: rows.map((r) => {
      const draft = parseAiMetaDraft(r.aiMetaDraft);
      return {
        id: r.id.toString(),
        type: subject,
        title: r.title,
        slug: r.slug,
        thumbUrl: thumbById.get(r.id) ?? null,
        live: {
          caption: r.aiCaption ?? "",
          scenario: r.aiScenario ?? "",
          tags: parseVisualTags(r.aiVisualTags),
          transcript: r.aiTranscript ?? "",
        },
        draft: draft && {
          caption: draft.caption,
          scenario: draft.scenario,
          tags: draft.tags,
          transcript: draft.transcript ?? "",
        },
        warning: draft?.warning ?? null,
      };
    }),
  };
}
