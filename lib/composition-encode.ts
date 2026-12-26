import { createHash } from "crypto";
import { loadImage } from "@napi-rs/canvas";
import {
  encodeComposition,
  compositionNeedsAnimatedEncode,
  type AssetBytesResolver,
} from "blob-editor/encode";
import { validateDocument, type CompositionDocument } from "blob-editor/core";
import {
  discardReplacedMediaGlass,
  encodePrismIdForSticker,
  ensurePublicStickerMediaLinked,
  getGlass,
} from "@/lib/glass";
import { enqueueJob } from "@/lib/jobs/enqueue";
import { JOB_TYPE } from "@/lib/jobs/types";
import { ensureNodeCanvas } from "@/lib/node-canvas";
import { prisma } from "@/lib/prisma";
import {
  appendProcessingLog,
  PROCESSING_SUBJECT,
} from "@/lib/processing-log";
import {
  WHATSAPP_OG_MAX_BYTES,
  maxBytesForMime,
  MEDIA_ASSET_STATUS,
  MEDIA_KIND,
  mimeToExt,
  primaryMediaKind,
  PROCESSING_STATUS,
} from "@/lib/stickers";
import {
  dropLeftoverVideoIfMuteGif,
  maxBytesForStickerMime,
  sourceHasAudioStream,
  stickerEncodeDurationMs,
  stickerWantsMuteGif,
} from "@/lib/mute-gif";
import { encodeWhatsAppOg } from "@/lib/whatsapp-og-encode";

// napi Image is CanvasImageSource-compatible at runtime; DOM typings disagree.
type FrameResolver = (
  assetId: string,
) => CanvasImageSource | null | Promise<CanvasImageSource | null>;

const STILL_KINDS = [
  MEDIA_KIND.chat,
  MEDIA_KIND.thumbnail,
  MEDIA_KIND.image,
] as const;

function assertDerivativeBudget(
  label: string,
  bytes: Uint8Array,
  max: number,
): void {
  if (bytes.byteLength > max) {
    throw new Error(
      `${label} derivative ${bytes.byteLength} bytes exceeds budget ${max}`,
    );
  }
}

/**
 * Enqueue composition encode (remote worker or single-flight local fallback).
 * Added images are stored as assets like the main one. Stickers saved before blob-editor 0.5 can
 * still name ov_* ids that were never uploaded; those exist only in the client stills.
 * Static stickers with complete client stills skip server re-encode.
 */
export function enqueueCompositionEncode(stickerId: bigint): void {
  enqueueJob(JOB_TYPE.compositionEncode, stickerId);
}

/** @deprecated alias for callers still importing the stub name */
export const enqueueStickerProcessing = enqueueCompositionEncode;

/** In-process encode core — used by local job fallback. */
export async function processCompositionEncode(
  stickerId: bigint,
): Promise<void> {
  await processComposition(stickerId);
}

async function hasClientStills(
  stickerId: bigint,
  revisionId: bigint,
): Promise<boolean> {
  const stills = await prisma.mediaAsset.findMany({
    where: {
      stickerId,
      compositionRevisionId: revisionId,
      kind: { in: [...STILL_KINDS] },
      status: MEDIA_ASSET_STATUS.ready,
    },
    select: { kind: true },
  });
  const kinds = new Set(stills.map((m) => m.kind));
  return STILL_KINDS.every((k) => kinds.has(k));
}

async function markReady(stickerId: bigint): Promise<void> {
  await prisma.sticker.update({
    where: { id: stickerId },
    data: { processingStatus: PROCESSING_STATUS.ready, processingError: null },
  });
}

async function processComposition(stickerId: bigint): Promise<void> {
  const sticker = await prisma.sticker.findUnique({
    where: { id: stickerId },
    include: {
      composition: {
        include: {
          revisions: { orderBy: { revision: "desc" }, take: 1 },
        },
      },
    },
  });
  if (!sticker?.composition) {
    return fail(stickerId, sticker?.title ?? "sticker", "Missing composition");
  }

  const comp = sticker.composition;
  const revision =
    comp.revisions[0] ??
    (comp.currentRevisionId
      ? await prisma.compositionRevision.findUnique({
          where: { id: comp.currentRevisionId },
        })
      : null);
  if (!revision) {
    return fail(stickerId, sticker.title, "Missing composition revision");
  }

  const hasAudioStream = await sourceHasAudioStream(revision.documentJson);
  const muteGif = stickerWantsMuteGif({
    documentJson: revision.documentJson,
    hasAudioStream,
  });
  const maxDurationMs = stickerEncodeDurationMs({
    kind: primaryMediaKind(revision.documentJson),
    muteGif,
  });
  const durationOpts =
    maxDurationMs != null ? { maxDurationMs } : undefined;

  let doc: CompositionDocument;
  try {
    doc = validateDocument(revision.documentJson, durationOpts);
  } catch (err) {
    return fail(
      stickerId,
      sticker.title,
      err instanceof Error ? err.message : "Invalid document",
    );
  }

  const needsAnimated = compositionNeedsAnimatedEncode(doc);
  if (!needsAnimated && (await hasClientStills(stickerId, revision.id))) {
    // Client stills are the product for static stickers (older ones may lack overlay files).
    await ensureWhatsAppOg(stickerId, revision.id, sticker.slug);
    await markReady(stickerId);
    await ensurePublicStickerMediaLinked(stickerId);
    return;
  }

  try {
    ensureNodeCanvas();
    const glass = getGlass();
    // Only numeric asset ids resolve to assets rows; older documents may name ov_* ids that were never stored.
    const assetIds = collectAssetIds(doc).filter((id) => /^\d+$/.test(id));
    const images = new Map<string, Awaited<ReturnType<typeof loadImage>>>();
    const bytesCache = new Map<string, Uint8Array>();

    for (const id of assetIds) {
      const asset = await prisma.asset.findUnique({ where: { id: BigInt(id) } });
      if (!asset) continue;
      const res = await glass.objects.download(asset.glassObjectId);
      const bytes = new Uint8Array(await res.arrayBuffer());
      bytesCache.set(id, bytes);
      if (
        asset.mimeType.startsWith("image/") &&
        asset.mimeType !== "image/gif"
      ) {
        images.set(id, await loadImage(Buffer.from(bytes)));
      } else if (asset.mimeType === "image/gif") {
        try {
          images.set(id, await loadImage(Buffer.from(bytes)));
        } catch {
          /* animated encode may use bytesResolver */
        }
      }
    }

    const frameResolver: FrameResolver = async (assetId) =>
      (images.get(assetId) as unknown as CanvasImageSource) ?? null;
    const bytesResolver: AssetBytesResolver = async (assetId) =>
      bytesCache.get(assetId) ?? null;

    const encoded = await encodeComposition(
      doc,
      frameResolver,
      bytesResolver,
      durationOpts,
    );

    const mimes = encoded.meta.mimeTypes;
    assertDerivativeBudget(
      "image",
      encoded.exports.full,
      maxBytesForMime(mimes.full, muteGif),
    );
    assertDerivativeBudget(
      "chat",
      encoded.exports.chat,
      maxBytesForMime(mimes.chat, muteGif),
    );
    assertDerivativeBudget(
      "thumbnail",
      encoded.exports.thumbnail,
      maxBytesForMime(mimes.thumbnail, muteGif),
    );
    if (encoded.exports.gif) {
      assertDerivativeBudget(
        "gif",
        encoded.exports.gif,
        maxBytesForStickerMime(mimes.gif ?? "image/gif", muteGif),
      );
    }
    if (encoded.exports.video) {
      assertDerivativeBudget(
        "video",
        encoded.exports.video,
        maxBytesForMime(mimes.video ?? "video/mp4"),
      );
    }

    const fallbackPrismId =
      (
        await prisma.asset.findFirst({
          where: { id: { in: assetIds.map((a) => BigInt(a)) } },
          select: { glassPrismId: true },
        })
      )?.glassPrismId ??
      (
        await prisma.mediaAsset.findFirst({
          where: { stickerId },
          select: { glassPrismId: true },
        })
      )?.glassPrismId;
    const prismId = await encodePrismIdForSticker(stickerId, fallbackPrismId);

    if (!prismId) {
      if (!needsAnimated && (await hasClientStills(stickerId, revision.id))) {
        await ensureWhatsAppOg(stickerId, revision.id, sticker.slug);
        await markReady(stickerId);
        await ensurePublicStickerMediaLinked(stickerId);
        return;
      }
      return fail(stickerId, sticker.title, "No GLASS prism for uploads");
    }

    const kinds: {
      kind: string;
      bytes: Uint8Array;
      mime: string;
      ext: string;
      w?: number;
      h?: number;
    }[] = [
      {
        kind: MEDIA_KIND.chat,
        bytes: encoded.exports.chat,
        mime: mimes.chat,
        ext: mimeToExt(mimes.chat),
        w: 128,
        h: 128,
      },
      {
        kind: MEDIA_KIND.thumbnail,
        bytes: encoded.exports.thumbnail,
        mime: mimes.thumbnail,
        ext: mimeToExt(mimes.thumbnail),
        w: 256,
        h: 256,
      },
      {
        kind: MEDIA_KIND.image,
        bytes: encoded.exports.full,
        mime: mimes.full,
        ext: mimeToExt(mimes.full),
        w: 1024,
        h: 1024,
      },
    ];
    if (encoded.exports.mask) {
      kinds.push({
        kind: MEDIA_KIND.mask,
        bytes: encoded.exports.mask,
        mime: mimes.mask ?? "image/png",
        ext: mimeToExt(mimes.mask ?? "image/png"),
      });
    }
    if (encoded.exports.gif) {
      kinds.push({
        kind: MEDIA_KIND.gif,
        bytes: encoded.exports.gif,
        mime: mimes.gif ?? "image/gif",
        ext: "gif",
      });
    }
    if (encoded.exports.video && !(muteGif && encoded.exports.gif)) {
      kinds.push({
        kind: MEDIA_KIND.video,
        bytes: encoded.exports.video,
        mime: mimes.video ?? "video/mp4",
        ext: "mp4",
      });
    }

    const ogStill =
      encoded.meta.firstFramePng ??
      (mimes.full.startsWith("image/") && mimes.full !== "image/gif"
        ? encoded.exports.full
        : null);
    if (!ogStill) {
      throw new Error("Missing first-frame still for WhatsApp OG");
    }
    const og = await encodeWhatsAppOg(ogStill);
    assertDerivativeBudget("og", og.bytes, WHATSAPP_OG_MAX_BYTES);
    kinds.push({
      kind: MEDIA_KIND.og,
      bytes: og.bytes,
      mime: og.mime,
      ext: og.ext,
      w: og.width,
      h: og.height,
    });

    for (const item of kinds) {
      if (item.kind === MEDIA_KIND.thumbnail) {
        const existing = await prisma.mediaAsset.findUnique({
          where: { stickerId_kind: { stickerId, kind: MEDIA_KIND.thumbnail } },
        });
        if (
          existing?.compositionRevisionId &&
          existing.compositionRevisionId !== revision.id
        ) {
          await prisma.mediaAsset.deleteMany({
            where: { stickerId, kind: MEDIA_KIND.prevThumbnail },
          });
          await prisma.mediaAsset.update({
            where: { id: existing.id },
            data: { kind: MEDIA_KIND.prevThumbnail },
          });
        }
      }

      const up = await glass.objects.upload({
        prismId,
        file: item.bytes,
        title: `${sticker.slug}-${item.kind}`,
        filename: `${sticker.slug}-${item.kind}.${item.ext}`,
        fileExtension: item.ext,
      });
      await discardReplacedMediaGlass(stickerId, item.kind, up.object_id);
      await prisma.mediaAsset.upsert({
        where: { stickerId_kind: { stickerId, kind: item.kind } },
        create: {
          stickerId,
          compositionRevisionId: revision.id,
          kind: item.kind,
          mimeType: item.mime,
          fileExtension: item.ext,
          width: item.w ?? null,
          height: item.h ?? null,
          durationMs: encoded.meta.duration_ms || null,
          hasAudio: encoded.meta.has_audio,
          sizeBytes: BigInt(item.bytes.length),
          checksumSha256: sha256Hex(item.bytes),
          glassObjectId: up.object_id,
          glassPrismId: prismId,
          status: MEDIA_ASSET_STATUS.ready,
        },
        update: {
          compositionRevisionId: revision.id,
          mimeType: item.mime,
          fileExtension: item.ext,
          width: item.w ?? null,
          height: item.h ?? null,
          durationMs: encoded.meta.duration_ms || null,
          hasAudio: encoded.meta.has_audio,
          sizeBytes: BigInt(item.bytes.length),
          checksumSha256: sha256Hex(item.bytes),
          glassObjectId: up.object_id,
          glassPrismId: prismId,
          status: MEDIA_ASSET_STATUS.ready,
        },
      });
    }

    await dropLeftoverVideoIfMuteGif(stickerId, {
      muteGif,
      gifReady: !!encoded.exports.gif,
    });

    if (encoded.exports.gif || encoded.exports.video) {
      try {
        const { ensureStickerStoryboard } = await import(
          "@/lib/search/ensure-storyboard"
        );
        await ensureStickerStoryboard(stickerId, { force: true });
      } catch (sbErr) {
        console.warn("storyboard encode skipped:", sbErr);
      }
    }

    await markReady(stickerId);
    await ensurePublicStickerMediaLinked(stickerId);
  } catch (err) {
    if (!needsAnimated && (await hasClientStills(stickerId, revision.id))) {
      await ensureWhatsAppOg(stickerId, revision.id, sticker.slug);
      await markReady(stickerId);
      await ensurePublicStickerMediaLinked(stickerId);
      return;
    }
    return fail(
      stickerId,
      sticker.title,
      err instanceof Error ? err.message : "Encode failed",
    );
  }
}

// fail() always throws — keep TS happy on control-flow after await fail()

function collectAssetIds(doc: CompositionDocument): string[] {
  const ids = new Set<string>();
  for (const o of doc.objects) {
    if (o.type === "media") {
      ids.add(o.asset_id);
      if (o.mask_asset_id) ids.add(o.mask_asset_id);
    }
  }
  return [...ids];
}

function sha256Hex(buf: Uint8Array): string {
  return createHash("sha256").update(buf).digest("hex");
}

/**
 * If current revision lacks ready `og`, build JPEG from existing full `image` in Glass.
 * Used when client stills skip full re-encode (legacy stickers / reprocess).
 */
async function ensureWhatsAppOg(
  stickerId: bigint,
  revisionId: bigint,
  slug: string,
): Promise<void> {
  const existingOg = await prisma.mediaAsset.findUnique({
    where: { stickerId_kind: { stickerId, kind: MEDIA_KIND.og } },
  });
  if (
    existingOg?.status === MEDIA_ASSET_STATUS.ready &&
    existingOg.compositionRevisionId === revisionId
  ) {
    return;
  }

  const image = await prisma.mediaAsset.findUnique({
    where: { stickerId_kind: { stickerId, kind: MEDIA_KIND.image } },
  });
  if (
    !image ||
    image.status !== MEDIA_ASSET_STATUS.ready ||
    !image.glassObjectId
  ) {
    return;
  }

  const glass = getGlass();
  const res = await glass.objects.download(image.glassObjectId);
  const fullBytes = new Uint8Array(await res.arrayBuffer());
  const og = await encodeWhatsAppOg(fullBytes);
  assertDerivativeBudget("og", og.bytes, WHATSAPP_OG_MAX_BYTES);

  const prismId =
    (await encodePrismIdForSticker(stickerId, image.glassPrismId)) ??
    image.glassPrismId;
  const up = await glass.objects.upload({
    prismId,
    file: og.bytes,
    title: `${slug}-og`,
    filename: `${slug}-og.${og.ext}`,
    fileExtension: og.ext,
  });
  await discardReplacedMediaGlass(stickerId, MEDIA_KIND.og, up.object_id);
  await prisma.mediaAsset.upsert({
    where: { stickerId_kind: { stickerId, kind: MEDIA_KIND.og } },
    create: {
      stickerId,
      compositionRevisionId: revisionId,
      kind: MEDIA_KIND.og,
      mimeType: og.mime,
      fileExtension: og.ext,
      width: og.width,
      height: og.height,
      sizeBytes: BigInt(og.bytes.length),
      checksumSha256: sha256Hex(og.bytes),
      glassObjectId: up.object_id,
      glassPrismId: prismId,
      status: MEDIA_ASSET_STATUS.ready,
    },
    update: {
      compositionRevisionId: revisionId,
      mimeType: og.mime,
      fileExtension: og.ext,
      width: og.width,
      height: og.height,
      sizeBytes: BigInt(og.bytes.length),
      checksumSha256: sha256Hex(og.bytes),
      glassObjectId: up.object_id,
      glassPrismId: prismId,
      status: MEDIA_ASSET_STATUS.ready,
    },
  });
  await ensurePublicStickerMediaLinked(stickerId);
}

async function fail(
  stickerId: bigint,
  title: string,
  message: string,
): Promise<never> {
  await prisma.sticker.update({
    where: { id: stickerId },
    data: {
      processingStatus: PROCESSING_STATUS.failed,
      processingError: message.slice(0, 2000),
    },
  });
  await appendProcessingLog({
    subjectType: PROCESSING_SUBJECT.sticker,
    subjectId: stickerId,
    subjectTitle: title,
    message,
  });
  throw new Error(message);
}

/** Delete derivative media (and GLASS objects) not tied to the current revision. */
export async function discardNonCurrentRevisionMedia(
  stickerId: bigint,
): Promise<void> {
  const composition = await prisma.composition.findUnique({
    where: { stickerId },
  });
  if (!composition?.currentRevisionId) return;

  const stale = await prisma.mediaAsset.findMany({
    where: {
      stickerId,
      OR: [
        { compositionRevisionId: null },
        { compositionRevisionId: { not: composition.currentRevisionId } },
        { kind: MEDIA_KIND.prevThumbnail },
      ],
    },
  });
  if (stale.length === 0) return;

  const glass = getGlass();
  const current = await prisma.mediaAsset.findMany({
    where: {
      stickerId,
      compositionRevisionId: composition.currentRevisionId,
    },
    select: { glassObjectId: true },
  });
  const keepObjects = new Set(current.map((m) => m.glassObjectId));

  for (const asset of stale) {
    if (!keepObjects.has(asset.glassObjectId)) {
      try {
        await glass.prisms.unlinkObject(asset.glassPrismId, asset.glassObjectId);
      } catch {
        /* best-effort */
      }
      try {
        await glass.objects.delete(asset.glassObjectId);
      } catch {
        /* best-effort */
      }
    }
    await prisma.mediaAsset.delete({ where: { id: asset.id } });
  }
}
