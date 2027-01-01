/** Structured search filters, turned into a safe Meili filter per index. */
import { MEILI_INDEX, type MeiliIndexUid } from "@/lib/meili/indexes";

export const CONTENT_TYPES = [
  "sticker",
  "poster",
  "clip",
  "post",
  "collection",
  "print",
  "blobber",
] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];

export const MEDIA_KIND_FILTERS = ["image", "gif", "video"] as const;
export type MediaKindFilter = (typeof MEDIA_KIND_FILTERS)[number];

export type SearchFilters = {
  types?: ContentType[];
  /** Category slug. */
  category?: string;
  /** Matches any of these, in human tags or AI tags. */
  tags?: string[];
  mediaKind?: MediaKindFilter;
  hasAudio?: boolean;
  blobberId?: string;
};

/** Clips and posts share one index, told apart by `kind`. */
export const INDEX_TYPES: Record<MeiliIndexUid, ContentType[]> = {
  stickers: ["sticker"],
  posters: ["poster"],
  clips: ["clip", "post"],
  collections: ["collection"],
  prints: ["print"],
  blobbers: ["blobber"],
};

const MEDIA_INDEXES = new Set<string>([
  MEILI_INDEX.stickers,
  MEILI_INDEX.posters,
  MEILI_INDEX.clips,
]);

export function quoteFilterValue(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/** True when only media items (not collections, prints, blobbers) can match. */
export function hasMediaFilter(f: SearchFilters): boolean {
  return Boolean(
    f.category ||
      f.tags?.length ||
      f.mediaKind ||
      f.hasAudio !== undefined ||
      f.blobberId,
  );
}

export function wantsType(f: SearchFilters, type: ContentType): boolean {
  return !f.types?.length || f.types.includes(type);
}

/** Meili filter for one index. null = nothing in this index can match. */
export function indexFilter(
  index: MeiliIndexUid,
  f: SearchFilters = {},
): string | null {
  const wanted = INDEX_TYPES[index].filter((t) => wantsType(f, t));
  if (!wanted.length) return null;
  if (!MEDIA_INDEXES.has(index)) return hasMediaFilter(f) ? null : "";

  const parts: string[] = [];
  if (wanted.length < INDEX_TYPES[index].length) {
    parts.push(`kind = ${quoteFilterValue(wanted[0]!)}`);
  }
  if (f.category) parts.push(`categorySlug = ${quoteFilterValue(f.category)}`);
  if (f.tags?.length) {
    const list = f.tags.map(quoteFilterValue).join(", ");
    parts.push(`(tags IN [${list}] OR aiVisualTags IN [${list}])`);
  }
  if (f.mediaKind) parts.push(`mediaKind = ${quoteFilterValue(f.mediaKind)}`);
  if (f.hasAudio !== undefined) parts.push(`hasAudio = ${f.hasAudio}`);
  if (f.blobberId) parts.push(`blobberId = ${quoteFilterValue(f.blobberId)}`);
  return parts.join(" AND ");
}

const isOneOf = <T extends string>(all: readonly T[], v: unknown): v is T =>
  typeof v === "string" && (all as readonly string[]).includes(v);

const words = (v: unknown): string[] =>
  (Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : [])
    .filter((x): x is string => typeof x === "string")
    .map((x) => x.trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, 10);

/** Read filters from query params or model arguments; unknown values are dropped. */
export function parseSearchFilters(
  raw: Record<string, unknown>,
): SearchFilters {
  const out: SearchFilters = {};
  const types = words(raw.types).filter((t) => isOneOf(CONTENT_TYPES, t));
  if (types.length) out.types = types as ContentType[];
  const category = words(raw.category)[0];
  if (category) out.category = category;
  const tags = words(raw.tags);
  if (tags.length) out.tags = tags;
  if (isOneOf(MEDIA_KIND_FILTERS, raw.mediaKind)) out.mediaKind = raw.mediaKind;
  if (raw.hasAudio === true || raw.hasAudio === "true") out.hasAudio = true;
  if (raw.hasAudio === false || raw.hasAudio === "false") out.hasAudio = false;
  const blobberId = String(raw.blobberId ?? "").trim();
  if (/^\d{1,18}$/.test(blobberId)) out.blobberId = blobberId;
  return out;
}

/** Content type of a search hit. */
export function hitType(hit: { index: string; id: string }): ContentType {
  if (hit.index === MEILI_INDEX.clips) {
    return hit.id.startsWith("post-") ? "post" : "clip";
  }
  return INDEX_TYPES[hit.index as MeiliIndexUid]?.[0] ?? "sticker";
}
