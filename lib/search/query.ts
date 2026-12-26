import { blobberMediaUrl } from "@/lib/blobber-media-url";
import { ensureMeiliIndexes } from "@/lib/meili/bootstrap";
import { getMeili, isMeiliConfigured } from "@/lib/meili/client";
import { MEILI_EMBEDDER, MEILI_INDEX } from "@/lib/meili/indexes";
import { MODERATION_STATUS } from "@/lib/moderation";
import { PRINT_STATUS } from "@/lib/prints";
import { prisma } from "@/lib/prisma";
import { logMeiliError } from "@/lib/processing-log";
import {
  PROCESSING_STATUS,
  VISIBILITY,
} from "@/lib/stickers";

export type SearchMode = "keywords" | "hybrid" | "semantic" | "visual";

/** Legacy API alias `image` → `visual`. */
export function normalizeSearchMode(mode: string | undefined | null): SearchMode {
  if (mode === "image" || mode === "visual") return "visual";
  if (mode === "keywords" || mode === "semantic" || mode === "hybrid") {
    return mode;
  }
  return "hybrid";
}

export type FederatedHit = {
  index: string;
  id: string;
  slug?: string;
  title?: string;
  name?: string;
  displayName?: string;
  kind?: string;
  [key: string]: unknown;
};

/** Fill previewUrl when Meili docs predate the field (no reindex required). */
async function hydratePreviewUrls(hits: FederatedHit[]): Promise<FederatedHit[]> {
  const needColl = new Set<string>();
  const needBlob = new Set<string>();
  const needPosts = new Set<string>();
  for (const h of hits) {
    if (h.previewUrl) continue;
    if (h.index === MEILI_INDEX.prints) {
      if (h.id.startsWith("sheet-")) {
        h.previewUrl = `/api/sheets/${h.id.slice(6)}/media/png`;
      } else if (h.id.startsWith("pack-")) {
        h.previewUrl = `/api/packs/${h.id.slice(5)}/media/png`;
      }
    } else if (h.index === MEILI_INDEX.stickers) {
      h.previewUrl = `/api/stickers/${h.id}/media/thumbnail`;
    } else if (h.index === MEILI_INDEX.posters) {
      h.previewUrl = `/api/posters/${h.id}/media/thumbnail`;
    } else if (h.index === MEILI_INDEX.clips) {
      if (h.id.startsWith("clip-")) {
        h.previewUrl = `/api/clips/${h.id.slice(5)}/media/thumbnail`;
      } else if (h.id.startsWith("post-")) {
        needPosts.add(h.id.slice(5));
      }
    } else if (h.index === MEILI_INDEX.collections) {
      needColl.add(h.id);
    } else if (h.index === MEILI_INDEX.blobbers) {
      needBlob.add(h.id);
    }
  }

  if (needColl.size) {
    const ids = [...needColl].flatMap((id) => {
      try {
        return [BigInt(id)];
      } catch {
        return [];
      }
    });
    if (ids.length) {
      const items = await prisma.collectionItem.findMany({
        where: { collectionId: { in: ids }, subjectType: "sticker" },
        orderBy: { sortOrder: "asc" },
        select: { collectionId: true, subjectId: true },
      });
      const cover = new Map<string, string>();
      for (const it of items) {
        const key = it.collectionId.toString();
        if (!cover.has(key)) cover.set(key, it.subjectId.toString());
      }
      for (const h of hits) {
        if (h.index !== MEILI_INDEX.collections || h.previewUrl) continue;
        const stickerId = cover.get(h.id);
        if (stickerId) {
          h.previewUrl = `/api/stickers/${stickerId}/media/thumbnail`;
        }
      }
    }
  }

  if (needBlob.size) {
    const ids = [...needBlob].flatMap((id) => {
      try {
        return [BigInt(id)];
      } catch {
        return [];
      }
    });
    if (ids.length) {
      const rows = await prisma.blobber.findMany({
        where: { id: { in: ids } },
        select: { id: true, avatarGlassObjectId: true },
      });
      const avatars = new Map(
        rows.map((b) => [
          b.id.toString(),
          blobberMediaUrl(b.avatarGlassObjectId) ?? "",
        ]),
      );
      for (const h of hits) {
        if (h.index !== MEILI_INDEX.blobbers || h.previewUrl) continue;
        const url = avatars.get(h.id);
        if (url) h.previewUrl = url;
      }
    }
  }

  if (needPosts.size) {
    const ids = [...needPosts].flatMap((id) => {
      try {
        return [BigInt(id)];
      } catch {
        return [];
      }
    });
    if (ids.length) {
      const posts = await prisma.post.findMany({
        where: { id: { in: ids } },
        select: {
          id: true,
          slides: { orderBy: { sortOrder: "asc" }, take: 1, select: { id: true } },
        },
      });
      const covers = new Map(
        posts.map((p) => [
          p.id.toString(),
          p.slides[0]
            ? `/api/posts/${p.id}/slides/${p.slides[0].id}/media/thumbnail`
            : "",
        ]),
      );
      for (const h of hits) {
        if (h.index !== MEILI_INDEX.clips || h.previewUrl || !h.id.startsWith("post-")) {
          continue;
        }
        const url = covers.get(h.id.slice(5));
        if (url) h.previewUrl = url;
      }
    }
  }

  return hits;
}

/** Round-robin mix so All stays one page of `limit`, not 6×limit. */
export function mixFederatedPage(hits: FederatedHit[], limit: number): FederatedHit[] {
  const order = [
    MEILI_INDEX.stickers,
    MEILI_INDEX.posters,
    MEILI_INDEX.clips,
    MEILI_INDEX.collections,
    MEILI_INDEX.prints,
    MEILI_INDEX.blobbers,
  ];
  const groups = new Map<string, FederatedHit[]>();
  for (const h of hits) {
    const list = groups.get(h.index) ?? [];
    list.push(h);
    groups.set(h.index, list);
  }
  const out: FederatedHit[] = [];
  let i = 0;
  while (out.length < limit) {
    let added = false;
    for (const idx of order) {
      const h = groups.get(idx)?.[i];
      if (!h) continue;
      out.push(h);
      added = true;
      if (out.length >= limit) break;
    }
    if (!added) break;
    i += 1;
  }
  return out;
}

async function warmClipEmbedder(): Promise<void> {
  const base = process.env.MEILI_MULTIMODAL_URL?.replace(/\/$/, "");
  if (!base) return;
  const model =
    process.env.MEILI_MULTIMODAL_MODEL?.trim() || "openclip-vit-b-32";
  const key = process.env.MEILI_MULTIMODAL_API_KEY?.trim();
  try {
    await fetch(`${base}/v1/embeddings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(key ? { Authorization: `Bearer ${key}` } : {}),
      },
      body: JSON.stringify({ model, input: "warmup" }),
      signal: AbortSignal.timeout(120_000),
    });
  } catch {
    /* Meili still tries; Prisma fallback remains if embed fails */
  }
}

/** Reciprocal rank fusion — Meili can't take image + q in one query. */
export function mergeRrfHits(
  lists: FederatedHit[][],
  limit: number,
  k = 60,
): FederatedHit[] {
  const scores = new Map<string, { hit: FederatedHit; score: number }>();
  for (const list of lists) {
    list.forEach((h, i) => {
      const key = `${h.index}:${h.id}`;
      const add = 1 / (k + i + 1);
      const prev = scores.get(key);
      if (prev) prev.score += add;
      else scores.set(key, { hit: h, score: add });
    });
  }
  return [...scores.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.hit);
}

export async function meiliFederatedSearch(opts: {
  q: string;
  mode?: SearchMode;
  limit?: number;
  offset?: number;
  filter?: string;
  media?: { mime: string; data: string };
}): Promise<{
  engine: "meili" | "prisma";
  hits: FederatedHit[];
  facetDistribution?: Record<string, Record<string, number>>;
  nextOffset?: number | null;
}> {
  const limit = opts.limit ?? 24;
  const offset = Math.max(0, opts.offset ?? 0);
  const mode = opts.mode ?? "hybrid";
  const q = opts.q.trim();

  // Meili multimodal: q + media hit different searchFragments → error. Run both, RRF.
  if (mode === "visual" && opts.media && q) {
    const fetchLimit = Math.min(96, Math.max(limit * 2, limit + 12));
    const [byVisual, byText] = await Promise.all([
      meiliFederatedSearch({
        q: "",
        mode: "visual",
        limit: fetchLimit,
        filter: opts.filter,
        media: opts.media,
      }),
      meiliFederatedSearch({
        q,
        mode: "hybrid",
        limit: fetchLimit,
        filter: opts.filter,
      }),
    ]);
    return {
      engine:
        byVisual.engine === "meili" || byText.engine === "meili"
          ? "meili"
          : "prisma",
      hits: await hydratePreviewUrls(
        mergeRrfHits([byVisual.hits, byText.hits], limit),
      ),
      facetDistribution:
        byVisual.facetDistribution ?? byText.facetDistribution,
    };
  }

  if (!isMeiliConfigured() || !(await ensureMeiliIndexes())) {
    return { engine: "prisma", hits: await hydratePreviewUrls(await prismaFallback(q, limit)) };
  }

  const meili = getMeili()!;
  const hybrid =
    mode === "keywords"
      ? undefined
      : {
          embedder:
            mode === "visual" ? MEILI_EMBEDDER.image : MEILI_EMBEDDER.text,
          semanticRatio: mode === "semantic" || mode === "visual" ? 1 : 0.5,
        };

  // CLIP unloads after idle; a cold CPU load can exceed Meili's 30s REST timeout.
  if (mode === "visual") await warmClipEmbedder();

  try {
    // Visual search must omit `q` — empty q still matches the text searchFragment
    // and Meili errors with "Query matches multiple search fragments".
    // Federated + scoped search honor the caller's page size (default 24).
    const stickerLimit = limit;
    const visualMedia = mode === "visual" && !!opts.media;
    const stickerParams: Record<string, unknown> = {
      limit: stickerLimit,
      offset,
      facets: ["categorySlug", "tags", "mediaKind"],
      ...(opts.filter ? { filter: opts.filter } : {}),
      ...(hybrid ? { hybrid } : {}),
      ...(visualMedia ? { media: { image: opts.media } } : { q }),
    };
    // Sticker agent filters (categorySlug, mediaKind) are not on library indexes.
    const libraryParams: Record<string, unknown> = {
      limit,
      offset,
      ...(hybrid ? { hybrid } : {}),
      ...(visualMedia ? { media: { image: opts.media } } : { q }),
    };
    const textHybrid =
      mode !== "keywords" && mode !== "visual"
        ? {
            hybrid: {
              embedder: MEILI_EMBEDDER.text,
              semanticRatio: mode === "semantic" ? 1 : 0.5,
            },
          }
        : {};
    // Image-only visual has empty q; skip indexes with no CLIP embedder
    // so Meili does not match-all collections/prints/blobbers.
    const skipTextOnly = visualMedia && !q;

    const multi = await meili.multiSearch({
      queries: [
        {
          indexUid: MEILI_INDEX.stickers,
          ...stickerParams,
        },
        ...(skipTextOnly
          ? []
          : [
              {
                indexUid: MEILI_INDEX.collections,
                q,
                limit,
                offset,
                ...textHybrid,
              },
              {
                indexUid: MEILI_INDEX.prints,
                q,
                limit,
                offset,
                ...textHybrid,
              },
              {
                indexUid: MEILI_INDEX.blobbers,
                q,
                limit,
                offset,
              },
            ]),
        {
          indexUid: MEILI_INDEX.posters,
          ...libraryParams,
        },
        {
          indexUid: MEILI_INDEX.clips,
          ...libraryParams,
        },
      ],
    });

    const hits: FederatedHit[] = [];
    let facetDistribution: Record<string, Record<string, number>> | undefined;
    for (const r of multi.results) {
      if (r.indexUid === MEILI_INDEX.stickers && r.facetDistribution) {
        facetDistribution = r.facetDistribution as Record<
          string,
          Record<string, number>
        >;
      }
      for (const h of r.hits) {
        hits.push({
          index: r.indexUid,
          ...(h as Record<string, unknown>),
          id: String((h as { id: string }).id),
        } as FederatedHit);
      }
    }

    // Incomplete index: Meili "success" with zero stickers skips SQL unless we fill.
    if (
      mode !== "visual" &&
      q &&
      !hits.some((h) => h.index === MEILI_INDEX.stickers)
    ) {
      const fb = (await prismaFallback(q, limit)).filter(
        (h) => h.index === MEILI_INDEX.stickers,
      );
      hits.push(...fb);
    }

    tallyStickerImpressions(hits);

    const mixed = mixFederatedPage(hits, limit);
    return {
      engine: "meili",
      hits: await hydratePreviewUrls(mixed),
      facetDistribution,
      nextOffset: mixed.length >= limit ? offset + limit : null,
    };
  } catch (err) {
    console.error("Meili search failed, Prisma fallback:", err);
    logMeiliError("federated search", err);
    const fb = await hydratePreviewUrls(
      await prismaFallback(q, offset + limit),
    );
    return {
      engine: "prisma",
      hits: fb.slice(offset, offset + limit),
      nextOffset: fb.length > offset + limit ? offset + limit : null,
    };
  }
}

function tallyStickerImpressions(hits: FederatedHit[]) {
  const stickerIds = hits
    .filter((h) => h.index === MEILI_INDEX.stickers)
    .map((h) => {
      try {
        return BigInt(h.id);
      } catch {
        return null;
      }
    })
    .filter((x): x is bigint => x != null);
  if (!stickerIds.length) return;
  void prisma.sticker
    .updateMany({
      where: { id: { in: stickerIds } },
      data: { searchAppearancesCount: { increment: 1 } },
    })
    .catch(() => {});
}

/** Single-index search — honors full `limit` and `offset` for page size 24. */
export async function meiliScopedSearch(opts: {
  index: "stickers" | "posters" | "clips" | "collections" | "prints" | "blobbers";
  q: string;
  mode?: SearchMode;
  limit?: number;
  offset?: number;
  filter?: string;
  media?: { mime: string; data: string };
}): Promise<{
  engine: "meili" | "prisma";
  hits: FederatedHit[];
  facetDistribution?: Record<string, Record<string, number>>;
  nextOffset?: number | null;
}> {
  const limit = opts.limit ?? 24;
  const offset = Math.max(0, opts.offset ?? 0);
  const q = opts.q.trim();
  const indexUid = MEILI_INDEX[opts.index];
  const visualIndex =
    opts.index === "stickers" ||
    opts.index === "posters" ||
    opts.index === "clips";
  const mode =
    opts.mode === "visual" && !visualIndex ? "keywords" : (opts.mode ?? "hybrid");

  // Visual + text needs RRF across fragments — reuse federated then filter.
  if (mode === "visual" && opts.media && q) {
    const fed = await meiliFederatedSearch({
      q,
      mode,
      limit,
      filter: opts.filter,
      media: opts.media,
    });
    return {
      ...fed,
      hits: fed.hits.filter((h) => h.index === indexUid),
    };
  }

  const prismaScoped = async () => {
    const all = (await prismaFallback(q, offset + limit + 1)).filter(
      (h) => h.index === indexUid,
    );
    return all.slice(offset, offset + limit);
  };

  if (!isMeiliConfigured() || !(await ensureMeiliIndexes())) {
    const hits = await hydratePreviewUrls(await prismaScoped());
    return {
      engine: "prisma",
      hits,
      nextOffset: hits.length >= limit ? offset + limit : null,
    };
  }

  const hybrid =
    mode === "keywords"
      ? undefined
      : {
          embedder:
            mode === "visual" ? MEILI_EMBEDDER.image : MEILI_EMBEDDER.text,
          semanticRatio: mode === "semantic" || mode === "visual" ? 1 : 0.5,
        };

  try {
    const meili = getMeili()!;
    const query = mode === "visual" && opts.media ? "" : q;
    const searchOpts: Record<string, unknown> = {
      limit: limit + 1,
      offset,
      ...(opts.filter && opts.index === "stickers"
        ? { filter: opts.filter }
        : {}),
      ...(hybrid ? { hybrid } : {}),
      ...(mode === "visual" && opts.media
        ? { media: { image: opts.media } }
        : {}),
    };
    if (opts.index === "stickers") {
      searchOpts.facets = ["categorySlug", "tags", "mediaKind"];
    }

    if (mode === "visual") await warmClipEmbedder();

    const res = await meili.index(indexUid).search(query, searchOpts);
    const rawHits: FederatedHit[] = res.hits.map((h: Record<string, unknown>) => ({
      index: indexUid,
      ...h,
      id: String(h.id),
    })) as FederatedHit[];
    const hasMore = rawHits.length > limit;
    const hits = hasMore ? rawHits.slice(0, limit) : rawHits;

    // Empty Meili success → SQL (incomplete index), except visual (no Prisma path).
    if (mode !== "visual" && q && hits.length === 0 && offset === 0) {
      const fb = await hydratePreviewUrls(await prismaScoped());
      return {
        engine: "prisma",
        hits: fb,
        nextOffset: fb.length >= limit ? offset + limit : null,
      };
    }

    if (opts.index === "stickers") tallyStickerImpressions(hits);

    return {
      engine: "meili",
      hits: await hydratePreviewUrls(hits),
      facetDistribution: res.facetDistribution as
        | Record<string, Record<string, number>>
        | undefined,
      nextOffset: hasMore ? offset + limit : null,
    };
  } catch (err) {
    console.error("Meili scoped search failed, Prisma fallback:", err);
    logMeiliError(`scoped search ${opts.index}`, err);
    return {
      engine: "prisma",
      hits: await hydratePreviewUrls(await prismaScoped()),
    };
  }
}

async function prismaFallback(q: string, limit: number): Promise<FederatedHit[]> {
  if (!q) return [];
  const stickers = await prisma.sticker.findMany({
    where: {
      visibility: VISIBILITY.public,
      moderationStatus: MODERATION_STATUS.approved,
      processingStatus: PROCESSING_STATUS.ready,
      OR: [
        { title: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
        { keywords: { contains: q, mode: "insensitive" } },
      ],
    },
    take: limit,
    orderBy: [{ popularityScore: "desc" }, { publishedAt: "desc" }],
    select: { id: true, slug: true, title: true },
  });
  const collections = await prisma.collection.findMany({
    where: {
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
      ],
    },
    take: limit,
    select: { id: true, slug: true, name: true },
  });
  const posters = await prisma.poster.findMany({
    where: {
      visibility: VISIBILITY.public,
      moderationStatus: MODERATION_STATUS.approved,
      processingStatus: PROCESSING_STATUS.ready,
      OR: [
        { title: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
      ],
    },
    take: limit,
    select: { id: true, slug: true, title: true },
  });
  const clips = await prisma.clip.findMany({
    where: {
      visibility: VISIBILITY.public,
      moderationStatus: MODERATION_STATUS.approved,
      processingStatus: PROCESSING_STATUS.ready,
      OR: [
        { title: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
      ],
    },
    take: limit,
    select: { id: true, slug: true, title: true },
  });
  const posts = await prisma.post.findMany({
    where: {
      visibility: VISIBILITY.public,
      moderationStatus: MODERATION_STATUS.approved,
      processingStatus: PROCESSING_STATUS.ready,
      OR: [
        { title: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
      ],
    },
    take: limit,
    select: { id: true, slug: true, title: true },
  });
  const blobbers = await prisma.blobber.findMany({
    where: {
      OR: [
        { displayName: { contains: q, mode: "insensitive" } },
        { slug: { contains: q, mode: "insensitive" } },
      ],
    },
    take: limit,
    select: { id: true, slug: true, displayName: true },
  });
  const sheets = await prisma.stickerSheet.findMany({
    where: {
      status: PRINT_STATUS.ready,
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
      ],
    },
    take: limit,
    select: { id: true, slug: true, name: true },
  });
  return [
    ...stickers.map((s) => ({
      index: MEILI_INDEX.stickers,
      id: s.id.toString(),
      slug: s.slug,
      title: s.title,
      previewUrl: `/api/stickers/${s.id}/media/thumbnail`,
    })),
    ...posters.map((p) => ({
      index: MEILI_INDEX.posters,
      id: p.id.toString(),
      slug: p.slug,
      title: p.title,
      previewUrl: `/api/posters/${p.id}/media/thumbnail`,
    })),
    ...clips.map((c) => ({
      index: MEILI_INDEX.clips,
      id: `clip-${c.id}`,
      slug: c.slug,
      title: c.title,
      kind: "clip",
      previewUrl: `/api/clips/${c.id}/media/thumbnail`,
    })),
    ...posts.map((p) => ({
      index: MEILI_INDEX.clips,
      id: `post-${p.id}`,
      slug: p.slug,
      title: p.title,
      kind: "post",
    })),
    ...collections.map((c) => ({
      index: MEILI_INDEX.collections,
      id: c.id.toString(),
      slug: c.slug,
      name: c.name,
    })),
    ...sheets.map((s) => ({
      index: MEILI_INDEX.prints,
      id: `sheet-${s.id}`,
      slug: s.slug,
      name: s.name,
      kind: "sheet",
    })),
    ...blobbers.map((b) => ({
      index: MEILI_INDEX.blobbers,
      id: b.id.toString(),
      slug: b.slug,
      displayName: b.displayName,
    })),
  ];
}

async function relatedFromPrisma(
  stickerId: bigint,
  categoryId: bigint | null,
  limit: number,
  excludeIds: Set<string>,
): Promise<FederatedHit[]> {
  const baseWhere = {
    id: { not: stickerId },
    visibility: VISIBILITY.public,
    moderationStatus: MODERATION_STATUS.approved,
    processingStatus: PROCESSING_STATUS.ready,
  };
  const out: FederatedHit[] = [];

  const push = (
    rows: { id: bigint; slug: string; title: string }[],
  ) => {
    for (const s of rows) {
      const id = s.id.toString();
      if (excludeIds.has(id) || out.some((h) => h.id === id)) continue;
      out.push({
        index: MEILI_INDEX.stickers,
        id,
        slug: s.slug,
        title: s.title,
      });
      if (out.length >= limit) return;
    }
  };

  if (categoryId != null) {
    push(
      await prisma.sticker.findMany({
        where: { ...baseWhere, categoryId },
        take: limit + excludeIds.size,
        orderBy: { popularityScore: "desc" },
        select: { id: true, slug: true, title: true },
      }),
    );
  }
  if (out.length < limit) {
    push(
      await prisma.sticker.findMany({
        where: baseWhere,
        take: limit + excludeIds.size,
        orderBy: { popularityScore: "desc" },
        select: { id: true, slug: true, title: true },
      }),
    );
  }
  return out;
}

export async function relatedStickers(
  stickerId: bigint,
  limit = 5,
): Promise<FederatedHit[]> {
  const self = await prisma.sticker.findUnique({
    where: { id: stickerId },
    select: {
      title: true,
      aiCaption: true,
      categoryId: true,
      tags: { select: { tag: { select: { name: true } } }, take: 8 },
    },
  });
  if (!self) return [];

  let hits: FederatedHit[] = [];

  if (isMeiliConfigured() && (await ensureMeiliIndexes())) {
    try {
      const meili = getMeili()!;
      const tagNames = self.tags.map((t) => t.tag.name).filter(Boolean);
      const q = [self.title, self.aiCaption, ...tagNames]
        .filter(Boolean)
        .join(" ");
      const res = await meili.index(MEILI_INDEX.stickers).search(q, {
        limit: limit + 1,
        filter: `id != "${stickerId.toString()}"`,
        hybrid: {
          embedder: MEILI_EMBEDDER.text,
          semanticRatio: 0.85,
        },
      });
      hits = res.hits.map((h: Record<string, unknown>) => ({
        index: MEILI_INDEX.stickers,
        ...h,
        id: String(h.id),
      })) as FederatedHit[];
      // Drop self if Meili ignored filter.
      hits = hits.filter((h) => h.id !== stickerId.toString()).slice(0, limit);
    } catch (err) {
      console.error("Meili related search failed, Prisma fallback:", err);
      logMeiliError("related stickers", err);
    }
  }

  if (hits.length < limit) {
    const fill = await relatedFromPrisma(
      stickerId,
      self.categoryId,
      limit - hits.length,
      new Set(hits.map((h) => h.id)),
    );
    hits = [...hits, ...fill];
  }

  return hits.slice(0, limit);
}
