import { COLLECTION_ITEM } from "@/lib/collections";
import { FAVORITE_SUBJECT } from "@/lib/favorites";
import { deleteGlassObjectBestEffort } from "@/lib/glass";
import { prisma } from "@/lib/prisma";

async function dropAsset(assetId: bigint) {
  const asset = await prisma.asset.findUnique({ where: { id: assetId } });
  if (!asset) return;
  await deleteGlassObjectBestEffort(asset.glassObjectId, asset.glassPrismId);
  await prisma.asset.delete({ where: { id: assetId } }).catch(() => {});
}

export async function purgePoster(id: bigint) {
  const poster = await prisma.poster.findUnique({ where: { id } });
  if (!poster) return;
  if (poster.thumbnailGlassObjectId) {
    await deleteGlassObjectBestEffort(
      poster.thumbnailGlassObjectId,
      poster.thumbnailGlassPrismId,
    );
  }
  if (poster.displayGlassObjectId) {
    await deleteGlassObjectBestEffort(
      poster.displayGlassObjectId,
      poster.displayGlassPrismId,
    );
  }
  await prisma.$transaction([
    prisma.favorite.deleteMany({
      where: { subjectType: FAVORITE_SUBJECT.poster, subjectId: id },
    }),
    prisma.collectionItem.deleteMany({
      where: { subjectType: COLLECTION_ITEM.poster, subjectId: id },
    }),
    prisma.job.deleteMany({ where: { subjectType: "poster", subjectId: id } }),
    prisma.$executeRaw`
      UPDATE landing_config
      SET featured_poster_ids = array_remove(featured_poster_ids, ${id})
    `,
    prisma.poster.delete({ where: { id } }),
  ]);
  await dropAsset(poster.originalAssetId);
  const { deletePosterSearch } = await import("@/lib/search/sync");
  await deletePosterSearch(id);
}

export async function purgeClip(id: bigint) {
  const clip = await prisma.clip.findUnique({ where: { id } });
  if (!clip) return;
  for (const [oid, pid] of [
    [clip.playbackGlassObjectId, clip.playbackGlassPrismId],
    [clip.thumbnailGlassObjectId, clip.thumbnailGlassPrismId],
  ] as const) {
    if (oid) await deleteGlassObjectBestEffort(oid, pid);
  }
  await prisma.$transaction([
    prisma.favorite.deleteMany({
      where: { subjectType: FAVORITE_SUBJECT.clip, subjectId: id },
    }),
    prisma.collectionItem.deleteMany({
      where: { subjectType: COLLECTION_ITEM.clip, subjectId: id },
    }),
    prisma.job.deleteMany({ where: { subjectType: "clip", subjectId: id } }),
    prisma.$executeRaw`
      UPDATE landing_config
      SET featured_clip_ids = array_remove(featured_clip_ids, ${`clip:${id}`})
    `,
    prisma.clip.delete({ where: { id } }),
  ]);
  await dropAsset(clip.originalAssetId);
  const { deleteClipSearch } = await import("@/lib/search/sync");
  await deleteClipSearch(`clip-${id}`);
}

export async function purgePost(id: bigint) {
  const post = await prisma.post.findUnique({
    where: { id },
    include: { slides: true },
  });
  if (!post) return;
  for (const slide of post.slides) {
    if (slide.thumbnailGlassObjectId) {
      await deleteGlassObjectBestEffort(
        slide.thumbnailGlassObjectId,
        slide.thumbnailGlassPrismId,
      );
    }
    await prisma.collectionItem.deleteMany({
      where: { subjectType: COLLECTION_ITEM.postSlide, subjectId: slide.id },
    });
  }
  await prisma.$transaction([
    prisma.favorite.deleteMany({
      where: { subjectType: FAVORITE_SUBJECT.post, subjectId: id },
    }),
    prisma.collectionItem.deleteMany({
      where: { subjectType: COLLECTION_ITEM.post, subjectId: id },
    }),
    prisma.job.deleteMany({ where: { subjectType: "post", subjectId: id } }),
    prisma.$executeRaw`
      UPDATE landing_config
      SET featured_clip_ids = array_remove(featured_clip_ids, ${`post:${id}`})
    `,
    prisma.post.delete({ where: { id } }),
  ]);
  for (const slide of post.slides) {
    await dropAsset(slide.originalAssetId);
  }
  const { deleteClipSearch } = await import("@/lib/search/sync");
  await deleteClipSearch(`post-${id}`);
}
