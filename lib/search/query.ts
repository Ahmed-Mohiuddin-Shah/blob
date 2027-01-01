import { blobberMediaUrl } from "@/lib/blobber-media-url";
import { ensureMeiliIndexes } from "@/lib/meili/bootstrap";
import { getMeili, isMeiliConfigured } from "@/lib/meili/client";
import { MEILI_EMBEDDER, MEILI_INDEX } from "@/lib/meili/indexes";
import { MODERATION_STATUS } from "@/lib/moderation";
import { PRINT_STATUS } from "@/lib/prints";
import { prisma } from "@/lib/prisma";
import { logMeiliError } from "@/lib/processing-log";
import { loadPublicMembers } from "@/lib/search/documents";
import {
  hasMediaFilter,
  INDEX_TYPES,
  indexFilter,
  quoteFilterValue,
  wantsType,
  type ContentType,
  type SearchFilters,
} from "@/lib/search/filters";
import { parseVisualTags } from "@/lib/search/meta-draft";
import type { EnrichSubject } from "@/lib/search/prompt-defaults";
import {
  MEDIA_ASSET_STATUS,
  MEDIA_KIND,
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
        where: { collectionId: { in: ids } },
        orderBy: { sortOrder: "asc" },
        select: { collectionId: true, subjectType: true, subjectId: true },
      });
      const cover = new Map<string, string>();
      for (const { ref, member } of await loadPublicMembers(items)) {
        const key = ref.collectionId.toString();
        if (member.previewUrl && !cover.has(key)) {
          cover.set(key, member.previewUrl);
        }
      }
      for (const h of hits) {
        if (h.index !== MEILI_INDEX.collections || h.previewUrl) continue;
        const url = cover.get(h.id);
        if (url) h.previewUrl = url;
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

const FACETS = ["categorySlug", "tags", "mediaKind"];

type FacetCounts = Record<string, Record<string, number>>;

function addFacets(into: FacetCounts, from: FacetCounts | undefined): void {
  for (const [facet, values] of Object.entries(from ?? {})) {
    const counts = (into[facet] ??= {});
    for (const [v, n] of Object.entries(values)) {
      counts[v] = (counts[v] ?? 0) + n;
    }
  }
}

/** Structured filters plus the older sticker-only raw Meili filter. */
function withRawFilter(filter: string, raw: string | undefined): string {
  if (!raw?.trim()) return filter;
  return filter ? `${filter} AND (${raw})` : raw;
}

export async function meiliFederatedSearch(opts: {
  q: string;
  mode?: SearchMode;
  limit?: number;
  offset?: number;
  /** Raw Meili filter. Stickers only, kept for existing API clients. */
  filter?: string;
  /** Applies to every type; types that can't match are left out. */
  filters?: SearchFilters;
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
  const filters = opts.filters ?? {};

  // Meili multimodal: q + media hit different searchFragments → error. Run both, RRF.
  if (mode === "visual" && opts.media && q) {
    const fetchLimit = Math.min(96, Math.max(limit * 2, limit + 12));
    const [byVisual, byText] = await Promise.all([
      meiliFederatedSearch({
        q: "",
        mode: "visual",
        limit: fetchLimit,
        filter: opts.filter,
        filters,
        media: opts.media,
      }),
      meiliFederatedSearch({
        q,
        mode: "hybrid",
        limit: fetchLimit,
        filter: opts.filter,
        filters,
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
    return { engine: "prisma", hits: await hydratePreviewUrls(await prismaFallback(q, limit, filters)) };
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
    const visualMedia = mode === "visual" && !!opts.media;
    const media: Record<string, unknown> = {
      ...(hybrid ? { hybrid } : {}),
      ...(visualMedia ? { media: { image: opts.media } } : { q }),
      facets: FACETS,
    };
    // Text-only indexes have no CLIP embedder.
    const text: Record<string, unknown> = {
      q,
      ...(hybrid && mode !== "visual" ? { hybrid } : {}),
    };
    // Image-only visual has empty q; skip indexes with no CLIP embedder
    // so Meili does not match-all collections/prints/blobbers.
    const skipTextOnly = visualMedia && !q;

    const queries = (
      [
        [MEILI_INDEX.stickers, media],
        [MEILI_INDEX.collections, text],
        [MEILI_INDEX.prints, text],
        [MEILI_INDEX.blobbers, { q }],
        [MEILI_INDEX.posters, media],
        [MEILI_INDEX.clips, media],
      ] as const
    ).flatMap(([indexUid, params]) => {
      if (skipTextOnly && params !== media) return [];
      let filter = indexFilter(indexUid, filters);
      if (filter === null) return [];
      if (indexUid === MEILI_INDEX.stickers) {
        filter = withRawFilter(filter, opts.filter);
      }
      return [
        { indexUid, limit, offset, ...params, ...(filter ? { filter } : {}) },
      ];
    });
    if (!queries.length) return { engine: "meili", hits: [], nextOffset: null };

    const multi = await meili.multiSearch({ queries });

    const hits: FederatedHit[] = [];
    const facetDistribution: FacetCounts = {};
    for (const r of multi.results) {
      addFacets(facetDistribution, r.facetDistribution as FacetCounts);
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
      offset === 0 &&
      !opts.filter &&
      wantsType(filters, "sticker") &&
      !hits.some((h) => h.index === MEILI_INDEX.stickers)
    ) {
      const fb = await prismaFallback(q, limit, {
        ...filters,
        types: ["sticker"],
      });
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
      await prismaFallback(q, offset + limit + 1, filters),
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
  /** Raw Meili filter. Stickers only, kept for existing API clients. */
  filter?: string;
  filters?: SearchFilters;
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

  // Scope and types must agree; clips and posts share one index.
  const inScope = INDEX_TYPES[opts.index].filter((t) =>
    wantsType(opts.filters ?? {}, t),
  );
  const filters: SearchFilters = { ...opts.filters, types: inScope };
  const structured = inScope.length ? indexFilter(opts.index, filters) : null;
  if (structured === null) return { engine: "meili", hits: [], nextOffset: null };

  // Visual + text needs RRF across fragments — reuse federated.
  if (mode === "visual" && opts.media && q) {
    return meiliFederatedSearch({
      q,
      mode,
      limit,
      filter: opts.filter,
      filters,
      media: opts.media,
    });
  }

  const prismaScoped = async () => {
    const all = await prismaFallback(q, offset + limit + 1, filters);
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
    const filter =
      opts.index === "stickers"
        ? withRawFilter(structured, opts.filter)
        : structured;
    const searchOpts: Record<string, unknown> = {
      limit: limit + 1,
      offset,
      ...(filter ? { filter } : {}),
      ...(hybrid ? { hybrid } : {}),
      ...(mode === "visual" && opts.media
        ? { media: { image: opts.media } }
        : {}),
    };
    if (visualIndex) searchOpts.facets = FACETS;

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

const PUBLIC_READY = {
  visibility: VISIBILITY.public,
  moderationStatus: MODERATION_STATUS.approved,
  processingStatus: PROCESSING_STATUS.ready,
};

/** Plain SQL search for when Meili is off or down. */
async function prismaFallback(
  q: string,
  limit: number,
  filters: SearchFilters = {},
): Promise<FederatedHit[]> {
  if (!q) return [];
  const contains = { contains: q, mode: "insensitive" } as const;
  // Skips the query when the filters rule a type out.
  const only = <T>(type: ContentType, possible: boolean, run: () => Promise<T[]>) =>
    possible && wantsType(filters, type) ? run() : Promise.resolve<T[]>([]);
  const noMediaFilter = !hasMediaFilter(filters);

  const mediaWhere = {
    ...PUBLIC_READY,
    ...(filters.category ? { category: { slug: filters.category } } : {}),
    ...(filters.blobberId ? { blobberId: BigInt(filters.blobberId) } : {}),
    AND: [
      {
        OR: [
          { title: contains },
          { description: contains },
          { aiCaption: contains },
          { aiScenario: contains },
          { aiVisualTags: contains },
        ],
      },
    ],
  };
  const tagsWhere = filters.tags?.length
    ? {
        OR: filters.tags.flatMap((name) => [
          {
            tags: {
              some: {
                tag: { name: { equals: name, mode: "insensitive" as const } },
              },
            },
          },
          // Stored as a JSON array, so the quotes make it a whole-tag match.
          {
            aiVisualTags: {
              contains: JSON.stringify(name),
              mode: "insensitive" as const,
            },
          },
        ]),
      }
    : {};
  const { mediaKind, hasAudio } = filters;
  const ready = { status: MEDIA_ASSET_STATUS.ready };
  const hasKind = (kind: string) => ({ media: { some: { kind, ...ready } } });
  const noKind = (kind: string) => ({ media: { none: { kind, ...ready } } });
  const stickerMedia = [
    ...(mediaKind === "video" ? [hasKind(MEDIA_KIND.video)] : []),
    ...(mediaKind === "gif"
      ? [hasKind(MEDIA_KIND.gif), noKind(MEDIA_KIND.video)]
      : []),
    ...(mediaKind === "image"
      ? [noKind(MEDIA_KIND.gif), noKind(MEDIA_KIND.video)]
      : []),
    ...(hasAudio === true ? [{ media: { some: { hasAudio: true } } }] : []),
    ...(hasAudio === false ? [{ media: { none: { hasAudio: true } } }] : []),
  ];
  const stillPossible = (!mediaKind || mediaKind === "image") && hasAudio !== true;
  const titled = { id: true, slug: true, title: true } as const;
  const named = { id: true, slug: true, name: true } as const;
  const newest = [{ likesCount: "desc" }, { publishedAt: "desc" }] as const;
  const nameWhere = { OR: [{ name: contains }, { description: contains }] };

  const [stickers, posters, clips, posts, collections, sheets, packs, blobbers] =
    await Promise.all([
      only("sticker", true, () =>
        prisma.sticker.findMany({
          where: {
            ...mediaWhere,
            ...tagsWhere,
            AND: [
              { OR: [...mediaWhere.AND[0]!.OR, { keywords: contains }] },
              ...stickerMedia,
            ],
          },
          take: limit,
          orderBy: [{ popularityScore: "desc" }, { publishedAt: "desc" }],
          select: titled,
        }),
      ),
      only("poster", stillPossible, () =>
        prisma.poster.findMany({
          where: { ...mediaWhere, ...tagsWhere },
          take: limit,
          orderBy: [...newest],
          select: titled,
        }),
      ),
      only("clip", !mediaKind || mediaKind === "video", () =>
        prisma.clip.findMany({
          where: {
            ...mediaWhere,
            ...tagsWhere,
            ...(hasAudio !== undefined ? { hasAudio } : {}),
            AND: [
              { OR: [...mediaWhere.AND[0]!.OR, { aiTranscript: contains }] },
            ],
          },
          take: limit,
          orderBy: [...newest],
          select: titled,
        }),
      ),
      only("post", stillPossible, () =>
        prisma.post.findMany({
          where: { ...mediaWhere, ...tagsWhere },
          take: limit,
          orderBy: [...newest],
          select: titled,
        }),
      ),
      only("collection", noMediaFilter, () =>
        prisma.collection.findMany({
          where: nameWhere,
          take: limit,
          orderBy: { likesCount: "desc" },
          select: named,
        }),
      ),
      only("print", noMediaFilter, () =>
        prisma.stickerSheet.findMany({
          where: { status: PRINT_STATUS.ready, ...nameWhere },
          take: limit,
          orderBy: { likesCount: "desc" },
          select: named,
        }),
      ),
      only("print", noMediaFilter, () =>
        prisma.stickerPack.findMany({
          where: { status: PRINT_STATUS.ready, ...nameWhere },
          take: limit,
          orderBy: { likesCount: "desc" },
          select: named,
        }),
      ),
      only("blobber", noMediaFilter, () =>
        prisma.blobber.findMany({
          where: {
            OR: [
              { displayName: contains },
              { slug: contains },
              { description: contains },
            ],
          },
          take: limit,
          select: { id: true, slug: true, displayName: true },
        }),
      ),
    ]);

  // hydratePreviewUrls fills in every previewUrl.
  return [
    ...stickers.map((s) => ({
      index: MEILI_INDEX.stickers,
      ...s,
      id: s.id.toString(),
    })),
    ...posters.map((p) => ({
      index: MEILI_INDEX.posters,
      ...p,
      id: p.id.toString(),
    })),
    ...clips.map((c) => ({
      index: MEILI_INDEX.clips,
      ...c,
      id: `clip-${c.id}`,
      kind: "clip",
    })),
    ...posts.map((p) => ({
      index: MEILI_INDEX.clips,
      ...p,
      id: `post-${p.id}`,
      kind: "post",
    })),
    ...collections.map((c) => ({
      index: MEILI_INDEX.collections,
      ...c,
      id: c.id.toString(),
    })),
    ...sheets.map((s) => ({
      index: MEILI_INDEX.prints,
      ...s,
      id: `sheet-${s.id}`,
      kind: "sheet",
    })),
    ...packs.map((p) => ({
      index: MEILI_INDEX.prints,
      ...p,
      id: `pack-${p.id}`,
      kind: "pack",
    })),
    ...blobbers.map((b) => ({
      index: MEILI_INDEX.blobbers,
      ...b,
      id: b.id.toString(),
    })),
  ];
}

const RELATED_SELECT = {
  title: true,
  aiCaption: true,
  aiVisualTags: true,
  categoryId: true,
  tags: { select: { tag: { select: { name: true } } }, take: 8 },
} as const;

type RelatedRow = { id: bigint; slug: string; title: string };
type RelatedWhere = typeof PUBLIC_READY & {
  id: { notIn: bigint[] };
  categoryId?: bigint;
};

/** Per-type pieces of "more like this". */
const RELATED = {
  sticker: {
    index: MEILI_INDEX.stickers,
    docId: (id: bigint) => id.toString(),
    load: (id: bigint) =>
      prisma.sticker.findUnique({ where: { id }, select: RELATED_SELECT }),
    top: (where: RelatedWhere, take: number): Promise<RelatedRow[]> =>
      prisma.sticker.findMany({
        where,
        take,
        orderBy: { popularityScore: "desc" },
        select: { id: true, slug: true, title: true },
      }),
  },
  poster: {
    index: MEILI_INDEX.posters,
    docId: (id: bigint) => id.toString(),
    load: (id: bigint) =>
      prisma.poster.findUnique({ where: { id }, select: RELATED_SELECT }),
    top: (where: RelatedWhere, take: number): Promise<RelatedRow[]> =>
      prisma.poster.findMany({
        where,
        take,
        orderBy: { likesCount: "desc" },
        select: { id: true, slug: true, title: true },
      }),
  },
  clip: {
    index: MEILI_INDEX.clips,
    docId: (id: bigint) => `clip-${id}`,
    load: (id: bigint) =>
      prisma.clip.findUnique({ where: { id }, select: RELATED_SELECT }),
    top: (where: RelatedWhere, take: number): Promise<RelatedRow[]> =>
      prisma.clip.findMany({
        where,
        take,
        orderBy: { likesCount: "desc" },
        select: { id: true, slug: true, title: true },
      }),
  },
  post: {
    index: MEILI_INDEX.clips,
    docId: (id: bigint) => `post-${id}`,
    load: (id: bigint) =>
      prisma.post.findUnique({ where: { id }, select: RELATED_SELECT }),
    top: (where: RelatedWhere, take: number): Promise<RelatedRow[]> =>
      prisma.post.findMany({
        where,
        take,
        orderBy: { likesCount: "desc" },
        select: { id: true, slug: true, title: true },
      }),
  },
} as const;

/** Items of the same type that are about the same thing. */
export async function relatedItems(
  subject: EnrichSubject,
  id: bigint,
  limit = 5,
): Promise<FederatedHit[]> {
  const type = RELATED[subject];
  const self = await type.load(id);
  if (!self) return [];
  const docId = type.docId(id);
  let hits: FederatedHit[] = [];

  if (isMeiliConfigured() && (await ensureMeiliIndexes())) {
    try {
      const q = [
        self.title,
        self.aiCaption,
        ...self.tags.map((t) => t.tag.name),
        ...parseVisualTags(self.aiVisualTags),
      ]
        .filter(Boolean)
        .join(" ");
      const res = await getMeili()!
        .index(type.index)
        .search(q, {
          limit: limit + 1,
          filter: [
            indexFilter(type.index, { types: [subject] }),
            `id != ${quoteFilterValue(docId)}`,
          ]
            .filter(Boolean)
            .join(" AND "),
          hybrid: { embedder: MEILI_EMBEDDER.text, semanticRatio: 0.85 },
        });
      hits = res.hits
        .map(
          (h: Record<string, unknown>) =>
            ({ index: type.index, ...h, id: String(h.id) }) as FederatedHit,
        )
        // Drop self if Meili ignored filter.
        .filter((h) => h.id !== docId)
        .slice(0, limit);
    } catch (err) {
      console.error("Meili related search failed, Prisma fallback:", err);
      logMeiliError(`related ${subject}`, err);
    }
  }

  // Top up with the most popular in the category, then overall.
  for (const categoryId of [self.categoryId, null]) {
    if (hits.length >= limit) break;
    const seen = hits.map((h) => BigInt(h.id.replace(/^\D+/, "")));
    const rows = await type.top(
      {
        ...PUBLIC_READY,
        id: { notIn: [id, ...seen] },
        ...(categoryId !== null ? { categoryId } : {}),
      },
      limit - hits.length,
    );
    hits = [
      ...hits,
      ...rows.map((r) => ({
        index: type.index,
        id: type.docId(r.id),
        slug: r.slug,
        title: r.title,
        kind: subject,
      })),
    ];
  }
  return hydratePreviewUrls(hits);
}
