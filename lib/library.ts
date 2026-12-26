/** Shared posters / clips / posts constants and access helpers. */

import { MODERATION_STATUS } from "@/lib/moderation";
import { PROCESSING_STATUS, VISIBILITY } from "@/lib/stickers";

export const POSTER_FORMAT = {
  png: "png",
  svg: "svg",
} as const;
export type PosterFormat = (typeof POSTER_FORMAT)[keyof typeof POSTER_FORMAT];

export const POSTER_MEDIA = {
  thumbnail: "thumbnail",
  display: "display",
  original: "original",
} as const;
export type PosterMediaKind = (typeof POSTER_MEDIA)[keyof typeof POSTER_MEDIA];

export const CLIP_MEDIA = {
  thumbnail: "thumbnail",
  playback: "playback",
  original: "original",
} as const;
export type ClipMediaKind = (typeof CLIP_MEDIA)[keyof typeof CLIP_MEDIA];

export const POST_SLIDE_MEDIA = {
  thumbnail: "thumbnail",
  original: "original",
} as const;

export const MAX_POSTER_PNG_BYTES = 40 * 1024 * 1024;
export const MAX_POSTER_SVG_BYTES = 8 * 1024 * 1024;
export const MAX_POSTER_LONG_EDGE = 3840;
export const MAX_CLIP_BYTES = 80 * 1024 * 1024;
export const MAX_CLIP_DURATION_MS = 90_000;
export const MAX_CLIP_LONG_EDGE = 3840;
export const MAX_POST_SLIDE_BYTES = 20 * 1024 * 1024;
export const MAX_POST_SLIDE_LONG_EDGE = 3840;
export const MIN_POST_SLIDES = 1;
export const MAX_POST_SLIDES = 20;

export const LIBRARY_PAGE_SIZE = 24;

export const SEARCH_PAGE_SIZE = 24;

/** Slice a result list to one search page. */
export function paginateSearchHits<T>(
  hits: T[],
  offset: number,
  size = SEARCH_PAGE_SIZE,
): { items: T[]; nextOffset: number | null } {
  const start = Math.max(0, offset);
  const items = hits.slice(start, start + size);
  return {
    items,
    nextOffset: start + size < hits.length ? start + size : null,
  };
}

export const SEARCH_SCOPE = {
  all: "all",
  stickers: "stickers",
  posters: "posters",
  clips: "clips",
  collections: "collections",
  prints: "prints",
  blobbers: "blobbers",
} as const;
export type SearchScope = (typeof SEARCH_SCOPE)[keyof typeof SEARCH_SCOPE];

export const CLIPS_BROWSE = {
  all: "all",
  videos: "videos",
  posts: "posts",
} as const;

export const MIN_WHATSAPP_PACK = 3;
export const MAX_WHATSAPP_PACK = 30;

/** Mute / no-audio sticker GIF matrix (blob-editor 0.6.0). */
export const MAX_MUTE_GIF_BYTES = 12 * 1024 * 1024;
export const MAX_MUTE_GIF_DURATION_MS = 20_000;

export type LibraryAccessRow = {
  visibility: string;
  moderationStatus: string;
  processingStatus: string;
  uploadedById: bigint;
  createdById: bigint;
  blobberUserId?: bigint | null;
};

export function isPublicLibraryBrowseable(s: {
  visibility: string;
  moderationStatus: string;
  processingStatus: string;
}): boolean {
  return (
    s.visibility === VISIBILITY.public &&
    s.moderationStatus === MODERATION_STATUS.approved &&
    s.processingStatus === PROCESSING_STATUS.ready
  );
}

export function isLibraryEditor(
  row: { uploadedById: bigint; createdById: bigint },
  viewerId: bigint,
  creditedBlobberUserId: bigint | null = null,
): boolean {
  if (viewerId === row.uploadedById || viewerId === row.createdById) return true;
  return creditedBlobberUserId != null && creditedBlobberUserId === viewerId;
}

export function canAccessLibraryItem(
  s: LibraryAccessRow,
  viewer: { viewerId: bigint | null; isAdmin: boolean },
): boolean {
  if (isPublicLibraryBrowseable(s)) return true;
  if (
    s.visibility === VISIBILITY.unlisted &&
    s.moderationStatus === MODERATION_STATUS.approved &&
    s.processingStatus === PROCESSING_STATUS.ready
  ) {
    return true;
  }
  if (
    viewer.viewerId != null &&
    isLibraryEditor(s, viewer.viewerId, s.blobberUserId ?? null)
  ) {
    return true;
  }
  if (viewer.isAdmin && s.moderationStatus !== MODERATION_STATUS.approved) {
    return true;
  }
  return false;
}

export function canOwnerEditLibrary(moderationStatus: string): boolean {
  return (
    moderationStatus === MODERATION_STATUS.approved ||
    moderationStatus === MODERATION_STATUS.needsEdit
  );
}

export function longEdge(width: number, height: number): number {
  return Math.max(width, height);
}

/** JSON-safe category payload. Prisma ids are BigInt and cannot go through NextResponse.json. */
export function libraryCategoryJson(
  category: { id: bigint; name: string; slug: string } | null,
) {
  return category
    ? { id: category.id.toString(), name: category.name, slug: category.slug }
    : null;
}
