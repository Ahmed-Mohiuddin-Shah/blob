import { enqueueCompositionEncode } from "@/lib/composition-encode";
import { deleteGlassObjectBestEffort } from "@/lib/glass";
import { COLLECTION_ITEM } from "@/lib/collections";
import { FAVORITE_SUBJECT } from "@/lib/favorites";
import { prisma } from "@/lib/prisma";
import { deleteStickerSearch } from "@/lib/search/sync";
import { MEDIA_KIND, PROCESSING_STATUS } from "@/lib/stickers";
import { MODERATION_STATUS } from "@/lib/moderation";

/** Collect original Asset ids referenced by this sticker's composition revisions. */
async function collectStickerAssetIds(stickerId: bigint): Promise<bigint[]> {
  const composition = await prisma.composition.findUnique({
    where: { stickerId },
    include: { revisions: { select: { documentJson: true } } },
  });
  if (!composition) return [];
  const ids = new Set<string>();
  for (const rev of composition.revisions) {
    const doc = rev.documentJson as {
      objects?: Array<{
        type?: string;
        asset_id?: string;
        mask_asset_id?: string;
      }>;
    } | null;
    if (!doc?.objects) continue;
    for (const o of doc.objects) {
      if (o.type !== "media") continue;
      if (o.asset_id && /^\d+$/.test(o.asset_id)) ids.add(o.asset_id);
      if (o.mask_asset_id && /^\d+$/.test(o.mask_asset_id)) {
        ids.add(o.mask_asset_id);
      }
    }
  }
  return [...ids].map((id) => BigInt(id));
}

/** Delete Assets (+ Glass) no longer referenced by any composition revision. */
async function gcUnreferencedAssets(assetIds: bigint[]): Promise<void> {
  for (const id of assetIds) {
    const needle = id.toString();
    const stillUsed = await prisma.$queryRaw<Array<{ id: bigint }>>`
      SELECT cr.id
      FROM composition_revisions cr
      WHERE cr.document_json::text LIKE ${"%" + `"asset_id":"${needle}"` + "%"}
         OR cr.document_json::text LIKE ${"%" + `"mask_asset_id":"${needle}"` + "%"}
      LIMIT 1
    `;
    if (stillUsed.length) continue;
    const asset = await prisma.asset.findUnique({ where: { id } });
    if (!asset) continue;
    await deleteGlassObjectBestEffort(asset.glassObjectId, asset.glassPrismId);
    await prisma.asset.delete({ where: { id } }).catch(() => {});
  }
}

/**
 * Hard purge sticker + media + polymorphic rows.
 * Reject path: refuses if on a sheet.
 * Superadmin library wipe: pass `{ detachSheets: true }` to drop sheet membership
 * (baked print PNGs/PDFs are left alone).
 */
export async function purgeSticker(
  stickerId: bigint,
  opts?: { detachSheets?: boolean },
): Promise<void> {
  const sticker = await prisma.sticker.findUnique({
    where: { id: stickerId },
    include: { media: true },
  });
  if (!sticker) return;

  const onSheet = await prisma.sheetSticker.count({ where: { stickerId } });
  if (onSheet > 0) {
    if (!opts?.detachSheets) {
      throw new Error(
        "Cannot purge: sticker is on a sticker sheet. Remove it from prints first.",
      );
    }
    await prisma.sheetSticker.deleteMany({ where: { stickerId } });
  }

  const assetIds = await collectStickerAssetIds(stickerId);

  const objects = new Map<string, string>();
  for (const asset of sticker.media) {
    objects.set(asset.glassObjectId, asset.glassPrismId);
  }
  for (const [objectId, prismId] of objects) {
    await deleteGlassObjectBestEffort(objectId, prismId);
  }

  await prisma.$transaction([
    prisma.favorite.deleteMany({
      where: { subjectType: FAVORITE_SUBJECT.sticker, subjectId: stickerId },
    }),
    prisma.collectionItem.deleteMany({
      where: { subjectType: COLLECTION_ITEM.sticker, subjectId: stickerId },
    }),
    prisma.job.deleteMany({
      where: { subjectType: "sticker", subjectId: stickerId },
    }),
    prisma.$executeRaw`
      UPDATE landing_config
      SET featured_sticker_ids = array_remove(featured_sticker_ids, ${stickerId})
    `,
    prisma.sticker.delete({ where: { id: stickerId } }),
  ]);

  await deleteStickerSearch(stickerId);
  await gcUnreferencedAssets(assetIds);
}

/**
 * Reject an edit of a previously published sticker: restore prior revision,
 * drop rejected stills, re-encode. Does not delete the sticker row.
 */
export async function restoreStickerAfterRejectedEdit(
  stickerId: bigint,
): Promise<void> {
  const sticker = await prisma.sticker.findUnique({
    where: { id: stickerId },
    include: {
      media: true,
      composition: {
        include: {
          revisions: { orderBy: { revision: "desc" } },
        },
      },
    },
  });
  if (!sticker?.composition) {
    throw new Error("Missing composition");
  }
  const revisions = sticker.composition.revisions;
  if (revisions.length < 2) {
    throw new Error("No prior revision to restore");
  }

  const prevThumb = sticker.media.find((m) => m.kind === MEDIA_KIND.prevThumbnail);
  const restoreRev =
    (prevThumb?.compositionRevisionId
      ? revisions.find((r) => r.id === prevThumb.compositionRevisionId)
      : null) ?? revisions[1];
  if (!restoreRev) {
    throw new Error("No prior revision to restore");
  }

  const rejectedRevIds = revisions
    .filter((r) => r.revision > restoreRev.revision)
    .map((r) => r.id);
  if (rejectedRevIds.length === 0) {
    throw new Error("No rejected revision to discard");
  }

  // Drop stills written for the rejected revision(s).
  const rejectedMedia = sticker.media.filter(
    (m) =>
      m.compositionRevisionId != null &&
      rejectedRevIds.some((id) => id === m.compositionRevisionId),
  );
  const keepIds = new Set(
    sticker.media
      .filter(
        (m) =>
          m.compositionRevisionId === restoreRev.id ||
          m.kind === MEDIA_KIND.prevThumbnail,
      )
      .map((m) => m.glassObjectId),
  );
  for (const asset of rejectedMedia) {
    if (!keepIds.has(asset.glassObjectId)) {
      await deleteGlassObjectBestEffort(asset.glassObjectId, asset.glassPrismId);
    }
    await prisma.mediaAsset.delete({ where: { id: asset.id } });
  }

  // Restore prior thumbnail from prev_thumbnail slot.
  const freshPrev = await prisma.mediaAsset.findUnique({
    where: {
      stickerId_kind: { stickerId, kind: MEDIA_KIND.prevThumbnail },
    },
  });
  if (freshPrev) {
    const existingThumb = await prisma.mediaAsset.findUnique({
      where: { stickerId_kind: { stickerId, kind: MEDIA_KIND.thumbnail } },
    });
    if (existingThumb) {
      if (!keepIds.has(existingThumb.glassObjectId)) {
        await deleteGlassObjectBestEffort(
          existingThumb.glassObjectId,
          existingThumb.glassPrismId,
        );
      }
      await prisma.mediaAsset.delete({ where: { id: existingThumb.id } });
    }
    await prisma.mediaAsset.update({
      where: { id: freshPrev.id },
      data: {
        kind: MEDIA_KIND.thumbnail,
        compositionRevisionId: restoreRev.id,
      },
    });
  }

  await prisma.composition.update({
    where: { id: sticker.composition.id },
    data: { currentRevisionId: restoreRev.id },
  });

  await prisma.compositionRevision.deleteMany({
    where: { id: { in: rejectedRevIds } },
  });

  await prisma.sticker.update({
    where: { id: stickerId },
    data: {
      moderationStatus: MODERATION_STATUS.approved,
      moderationNote: null,
      processingStatus: PROCESSING_STATUS.processing,
      processingError: null,
    },
  });

  enqueueCompositionEncode(stickerId);
}
