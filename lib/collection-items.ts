/** Resolve mixed collection membership into card payloads. */

import { COLLECTION_ITEM } from "@/lib/collections";
import { blobberPublicHref } from "@/lib/blobbers";
import { PRINT_STATUS } from "@/lib/prints";
import { prisma } from "@/lib/prisma";
import {
  CARD_MEDIA_KINDS,
  MEDIA_ASSET_STATUS,
  stickerPreviewUrl,
  stickerTypeFromKinds,
  videoHasAudio,
} from "@/lib/stickers";
// MEDIA_KIND unused — cards use sticker helpers

export type CollectionCardItem = {
  subjectType: string;
  id: string;
  title: string;
  slug: string;
  href: string;
  thumbUrl: string | null;
  author: string;
  type: string;
  blobberHref?: string | null;
  hasAudio?: boolean | null;
  postId?: string;
};

export async function resolveCollectionCards(
  items: { subjectType: string; subjectId: bigint }[],
): Promise<CollectionCardItem[]> {
  const ids = (type: string) =>
    items.filter((i) => i.subjectType === type).map((i) => i.subjectId);

  const stickerIds = ids(COLLECTION_ITEM.sticker);
  const posterIds = ids(COLLECTION_ITEM.poster);
  const clipIds = ids(COLLECTION_ITEM.clip);
  const postIds = ids(COLLECTION_ITEM.post);
  const slideIds = ids(COLLECTION_ITEM.postSlide);
  const sheetIds = ids(COLLECTION_ITEM.stickerSheet);
  const packIds = ids(COLLECTION_ITEM.stickerPack);

  const [stickers, posters, clips, posts, slides, sheets, packs] =
    await Promise.all([
      stickerIds.length
        ? prisma.sticker.findMany({
            where: { id: { in: stickerIds } },
            include: {
              blobber: { select: { id: true, displayName: true, slug: true } },
              media: {
                where: {
                  kind: { in: [...CARD_MEDIA_KINDS] },
                  status: MEDIA_ASSET_STATUS.ready,
                },
                select: { kind: true, hasAudio: true, mimeType: true },
              },
            },
          })
        : Promise.resolve([]),
      posterIds.length
        ? prisma.poster.findMany({
            where: { id: { in: posterIds } },
            include: {
              blobber: { select: { id: true, displayName: true, slug: true } },
            },
          })
        : Promise.resolve([]),
      clipIds.length
        ? prisma.clip.findMany({
            where: { id: { in: clipIds } },
            include: {
              blobber: { select: { id: true, displayName: true, slug: true } },
            },
          })
        : Promise.resolve([]),
      postIds.length
        ? prisma.post.findMany({
            where: { id: { in: postIds } },
            include: {
              blobber: { select: { id: true, displayName: true, slug: true } },
              slides: { orderBy: { sortOrder: "asc" }, take: 1 },
            },
          })
        : Promise.resolve([]),
      slideIds.length
        ? prisma.postSlide.findMany({
            where: { id: { in: slideIds } },
            include: {
              post: {
                select: {
                  id: true,
                  slug: true,
                  title: true,
                  blobber: {
                    select: { id: true, displayName: true, slug: true },
                  },
                },
              },
            },
          })
        : Promise.resolve([]),
      sheetIds.length
        ? prisma.stickerSheet.findMany({
            where: { id: { in: sheetIds }, status: PRINT_STATUS.ready },
            include: {
              createdBy: { select: { username: true, displayName: true } },
            },
          })
        : Promise.resolve([]),
      packIds.length
        ? prisma.stickerPack.findMany({
            where: { id: { in: packIds }, status: PRINT_STATUS.ready },
            include: {
              createdBy: { select: { username: true, displayName: true } },
            },
          })
        : Promise.resolve([]),
    ]);

  const stickerMap = new Map(stickers.map((s) => [s.id.toString(), s]));
  const posterMap = new Map(posters.map((s) => [s.id.toString(), s]));
  const clipMap = new Map(clips.map((s) => [s.id.toString(), s]));
  const postMap = new Map(posts.map((s) => [s.id.toString(), s]));
  const slideMap = new Map(slides.map((s) => [s.id.toString(), s]));
  const sheetMap = new Map(sheets.map((s) => [s.id.toString(), s]));
  const packMap = new Map(packs.map((s) => [s.id.toString(), s]));

  const out: CollectionCardItem[] = [];
  for (const item of items) {
    const key = item.subjectId.toString();
    if (item.subjectType === COLLECTION_ITEM.sticker) {
      const s = stickerMap.get(key);
      if (!s) continue;
      out.push({
        subjectType: COLLECTION_ITEM.sticker,
        id: key,
        title: s.title,
        slug: s.slug,
        href: `/stickers/${s.slug}`,
        thumbUrl: stickerPreviewUrl(s.id, s.media),
        author: s.blobber?.displayName ?? "",
        blobberHref: s.blobber ? blobberPublicHref(s.blobber) : null,
        type: stickerTypeFromKinds(s.media.map((m) => m.kind)),
        hasAudio: videoHasAudio(s.media),
      });
    } else if (item.subjectType === COLLECTION_ITEM.poster) {
      const p = posterMap.get(key);
      if (!p) continue;
      out.push({
        subjectType: COLLECTION_ITEM.poster,
        id: key,
        title: p.title,
        slug: p.slug,
        href: `/posters/${p.slug}`,
        thumbUrl: `/api/posters/${p.id}/media/thumbnail`,
        author: p.blobber?.displayName ?? "",
        blobberHref: p.blobber ? blobberPublicHref(p.blobber) : null,
        type: "POSTER",
      });
    } else if (item.subjectType === COLLECTION_ITEM.clip) {
      const c = clipMap.get(key);
      if (!c) continue;
      out.push({
        subjectType: COLLECTION_ITEM.clip,
        id: key,
        title: c.title,
        slug: c.slug,
        href: `/clips/${c.slug}`,
        thumbUrl: `/api/clips/${c.id}/media/thumbnail`,
        author: c.blobber?.displayName ?? "",
        blobberHref: c.blobber ? blobberPublicHref(c.blobber) : null,
        type: "CLIP",
        hasAudio: c.hasAudio,
      });
    } else if (item.subjectType === COLLECTION_ITEM.post) {
      const p = postMap.get(key);
      if (!p) continue;
      const cover = p.slides[0];
      out.push({
        subjectType: COLLECTION_ITEM.post,
        id: key,
        title: p.title,
        slug: p.slug,
        href: `/posts/${p.slug}`,
        thumbUrl: cover
          ? `/api/posts/${p.id}/slides/${cover.id}/media/thumbnail`
          : null,
        author: p.blobber?.displayName ?? "",
        blobberHref: p.blobber ? blobberPublicHref(p.blobber) : null,
        type: "POST",
      });
    } else if (item.subjectType === COLLECTION_ITEM.postSlide) {
      const s = slideMap.get(key);
      if (!s) continue;
      out.push({
        subjectType: COLLECTION_ITEM.postSlide,
        id: key,
        title: `${s.post.title} · ${s.sortOrder + 1}`,
        slug: s.post.slug,
        href: `/posts/${s.post.slug}`,
        thumbUrl: `/api/posts/${s.post.id}/slides/${s.id}/media/thumbnail`,
        author: s.post.blobber?.displayName ?? "",
        blobberHref: s.post.blobber ? blobberPublicHref(s.post.blobber) : null,
        type: "SLIDE",
        postId: s.post.id.toString(),
      });
    } else if (item.subjectType === COLLECTION_ITEM.stickerSheet) {
      const s = sheetMap.get(key);
      if (!s) continue;
      out.push({
        subjectType: COLLECTION_ITEM.stickerSheet,
        id: key,
        title: s.name,
        slug: s.slug,
        href: `/prints/sheets/${s.slug}`,
        thumbUrl: `/api/sheets/${s.id}/media/png`,
        author: s.createdBy.displayName || s.createdBy.username,
        type: "SHEET",
      });
    } else if (item.subjectType === COLLECTION_ITEM.stickerPack) {
      const p = packMap.get(key);
      if (!p) continue;
      out.push({
        subjectType: COLLECTION_ITEM.stickerPack,
        id: key,
        title: p.name,
        slug: p.slug,
        href: `/prints/packs/${p.slug}`,
        thumbUrl: `/api/packs/${p.id}/media/png`,
        author: p.createdBy.displayName || p.createdBy.username,
        type: "PACK",
      });
    }
  }
  return out;
}

export async function collectionSubjectExists(
  subjectType: string,
  subjectId: bigint,
): Promise<boolean> {
  if (subjectType === COLLECTION_ITEM.sticker) {
    return !!(await prisma.sticker.findUnique({
      where: { id: subjectId },
      select: { id: true },
    }));
  }
  if (subjectType === COLLECTION_ITEM.poster) {
    return !!(await prisma.poster.findUnique({
      where: { id: subjectId },
      select: { id: true },
    }));
  }
  if (subjectType === COLLECTION_ITEM.clip) {
    return !!(await prisma.clip.findUnique({
      where: { id: subjectId },
      select: { id: true },
    }));
  }
  if (subjectType === COLLECTION_ITEM.post) {
    return !!(await prisma.post.findUnique({
      where: { id: subjectId },
      select: { id: true },
    }));
  }
  if (subjectType === COLLECTION_ITEM.postSlide) {
    return !!(await prisma.postSlide.findUnique({
      where: { id: subjectId },
      select: { id: true },
    }));
  }
  if (subjectType === COLLECTION_ITEM.stickerSheet) {
    const s = await prisma.stickerSheet.findUnique({
      where: { id: subjectId },
      select: { status: true },
    });
    return s?.status === PRINT_STATUS.ready;
  }
  if (subjectType === COLLECTION_ITEM.stickerPack) {
    const p = await prisma.stickerPack.findUnique({
      where: { id: subjectId },
      select: { status: true },
    });
    return p?.status === PRINT_STATUS.ready;
  }
  return false;
}
