import { encodePrismIdForSticker, getPublicPrismId } from "@/lib/glass";
import { getResolvedMetaPrompts } from "@/lib/search/prompts";
import {
  type CatalogReindexJobPayload,
  type CompositionJobPayload,
  type EnrichSource,
  type JobPayload,
  type PackJobPayload,
  type EnrichJobPayload,
  type SheetJobPayload,
} from "@/lib/jobs/payload-types";
import {
  ENRICH_JOB,
  enrichSubjectOf,
  JOB_TYPE,
  type JobType,
} from "@/lib/jobs/types";
import type { EnrichSubject } from "@/lib/search/prompt-defaults";
import { prisma } from "@/lib/prisma";
import { pickSearchEnrichMedia } from "@/lib/search/enrich-media";
import {
  MEDIA_ASSET_STATUS,
  MEDIA_KIND,
  primaryMediaKind,
} from "@/lib/stickers";
import {
  sourceHasAudioStream,
  stickerEncodeDurationMs,
  stickerWantsMuteGif,
} from "@/lib/mute-gif";

export type {
  CatalogReindexJobPayload,
  CompositionJobPayload,
  JobPayload,
  PackJobPayload,
  EnrichJobPayload,
  SheetJobPayload,
} from "@/lib/jobs/payload-types";

export async function buildJobPayload(
  type: JobType,
  subjectId: bigint,
): Promise<JobPayload> {
  if (type === JOB_TYPE.compositionEncode) {
    return buildCompositionPayload(subjectId);
  }
  if (type === JOB_TYPE.sheetEncode) {
    return buildSheetPayload(subjectId);
  }
  const enrichSubject = enrichSubjectOf(type);
  if (enrichSubject) return buildEnrichPayload(enrichSubject, subjectId);
  if (type === JOB_TYPE.catalogReindex) {
    // App-local only; claim path should never reach here for remote workers.
    void subjectId;
    const payload: CatalogReindexJobPayload = {
      kind: JOB_TYPE.catalogReindex,
    };
    return payload;
  }
  return buildPackPayload(subjectId);
}

type EnrichMedia = Pick<
  EnrichJobPayload,
  "title" | "motion" | "sources" | "stillFallback" | "hasAudio"
>;

async function stickerEnrichMedia(id: bigint): Promise<EnrichMedia> {
  const sticker = await prisma.sticker.findUnique({
    where: { id },
    include: { media: true },
  });
  if (!sticker) throw new Error("Missing sticker");
  const media = sticker.media.filter((m) => m.status === MEDIA_ASSET_STATUS.ready);
  const motion =
    media.find((m) => m.kind === MEDIA_KIND.gif) ??
    media.find((m) => m.kind === MEDIA_KIND.video);
  const still = pickSearchEnrichMedia(media);
  const source = motion ?? still;
  if (!source) throw new Error("No preview media to caption");
  return {
    title: sticker.title,
    motion: Boolean(motion),
    sources: [source],
    stillFallback: motion ? still : null,
    hasAudio: false,
  };
}

async function posterEnrichMedia(id: bigint): Promise<EnrichMedia> {
  const p = await prisma.poster.findUnique({ where: { id } });
  if (!p) throw new Error("Missing poster");
  const glassObjectId = p.displayGlassObjectId ?? p.thumbnailGlassObjectId;
  if (!glassObjectId) throw new Error("Poster has no display image to caption");
  return {
    title: p.title,
    motion: false,
    sources: [{ glassObjectId, mimeType: "image/webp" }],
    stillFallback: null,
    hasAudio: false,
  };
}

async function clipEnrichMedia(id: bigint): Promise<EnrichMedia> {
  const c = await prisma.clip.findUnique({ where: { id } });
  if (!c) throw new Error("Missing clip");
  if (!c.playbackGlassObjectId) throw new Error("Clip has no playback video");
  return {
    title: c.title,
    motion: true,
    sources: [
      {
        glassObjectId: c.playbackGlassObjectId,
        mimeType: c.playbackMimeType ?? "video/mp4",
      },
    ],
    stillFallback: c.thumbnailGlassObjectId
      ? {
          glassObjectId: c.thumbnailGlassObjectId,
          mimeType: c.thumbnailMimeType ?? "image/jpeg",
        }
      : null,
    hasAudio: c.hasAudio,
  };
}

async function postEnrichMedia(id: bigint): Promise<EnrichMedia> {
  const post = await prisma.post.findUnique({
    where: { id },
    include: { slides: { orderBy: { sortOrder: "asc" } } },
  });
  if (!post) throw new Error("Missing post");
  // Originals, not the 512px thumbnails: slides often carry small text.
  const assets = await prisma.asset.findMany({
    where: { id: { in: post.slides.map((s) => s.originalAssetId) } },
    select: { id: true, glassObjectId: true, mimeType: true },
  });
  const byId = new Map(assets.map((a) => [a.id, a]));
  const sources = post.slides.map((s) => {
    const a = byId.get(s.originalAssetId);
    if (!a) throw new Error(`Missing original for slide ${s.sortOrder + 1}`);
    return { glassObjectId: a.glassObjectId, mimeType: a.mimeType };
  });
  if (!sources.length) throw new Error("Post has no slides to caption");
  return {
    title: post.title,
    motion: false,
    sources,
    stillFallback: null,
    hasAudio: false,
  };
}

const ENRICH_MEDIA: Record<
  EnrichSubject,
  (id: bigint) => Promise<EnrichMedia>
> = {
  sticker: stickerEnrichMedia,
  poster: posterEnrichMedia,
  clip: clipEnrichMedia,
  post: postEnrichMedia,
};

const toSource = (s: EnrichSource): EnrichSource => ({
  glassObjectId: s.glassObjectId,
  mimeType: s.mimeType,
});

export async function buildEnrichPayload(
  subject: EnrichSubject,
  subjectId: bigint,
): Promise<EnrichJobPayload> {
  const media = await ENRICH_MEDIA[subject](subjectId);
  return {
    ...media,
    // Prisma rows carry BigInt columns that cannot be serialised to a worker.
    sources: media.sources.map(toSource),
    stillFallback: media.stillFallback && toSource(media.stillFallback),
    kind: ENRICH_JOB[subject],
    subject,
    subjectId: subjectId.toString(),
    prompts: await getResolvedMetaPrompts(),
  };
}

async function buildCompositionPayload(
  stickerId: bigint,
): Promise<CompositionJobPayload> {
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
    throw new Error("Missing composition");
  }
  const comp = sticker.composition;
  const revision =
    comp.revisions[0] ??
    (comp.currentRevisionId
      ? await prisma.compositionRevision.findUnique({
          where: { id: comp.currentRevisionId },
        })
      : null);
  if (!revision) throw new Error("Missing composition revision");

  const doc = revision.documentJson as { objects?: Array<{ type?: string; asset_id?: string; mask_asset_id?: string }> };
  const assetIdSet = new Set<string>();
  for (const o of doc.objects ?? []) {
    if (o.type === "media" && o.asset_id && /^\d+$/.test(o.asset_id)) {
      assetIdSet.add(o.asset_id);
      if (o.mask_asset_id && /^\d+$/.test(o.mask_asset_id)) {
        assetIdSet.add(o.mask_asset_id);
      }
    }
  }
  const assetIds = [...assetIdSet].map((id) => BigInt(id));
  const assets = assetIds.length
    ? await prisma.asset.findMany({ where: { id: { in: assetIds } } })
    : [];

  const fallbackPrismId =
    assets[0]?.glassPrismId ??
    (
      await prisma.mediaAsset.findFirst({
        where: { stickerId },
        select: { glassPrismId: true },
      })
    )?.glassPrismId ??
    null;
  const prismId = await encodePrismIdForSticker(stickerId, fallbackPrismId);

  const hasAudioStream = await sourceHasAudioStream(revision.documentJson);
  const muteGif = stickerWantsMuteGif({
    documentJson: revision.documentJson,
    hasAudioStream,
  });
  const maxDurationMs = stickerEncodeDurationMs({
    kind: primaryMediaKind(revision.documentJson),
    muteGif,
  });

  return {
    kind: JOB_TYPE.compositionEncode,
    stickerId: stickerId.toString(),
    slug: sticker.slug,
    title: sticker.title,
    revisionId: revision.id.toString(),
    documentJson: revision.documentJson,
    maxDurationMs: maxDurationMs ?? null,
    muteGif,
    prismId,
    assets: assets.map((a) => ({
      id: a.id.toString(),
      glassObjectId: a.glassObjectId,
      mimeType: a.mimeType,
    })),
  };
}

async function buildSheetPayload(sheetId: bigint): Promise<SheetJobPayload> {
  const sheet = await prisma.stickerSheet.findUnique({
    where: { id: sheetId },
    include: { stickers: { orderBy: { sortOrder: "asc" } } },
  });
  if (!sheet) throw new Error("Missing sheet");

  const stickerIds = sheet.stickers.map((s) => s.stickerId);
  const media = await prisma.mediaAsset.findMany({
    where: {
      stickerId: { in: stickerIds },
      kind: MEDIA_KIND.image,
      status: MEDIA_ASSET_STATUS.ready,
    },
  });

  return {
    kind: JOB_TYPE.sheetEncode,
    sheetId: sheetId.toString(),
    slug: sheet.slug,
    name: sheet.name,
    printDocumentJson: sheet.printDocumentJson,
    prismId: await getPublicPrismId(),
    stickers: media.map((m) => ({
      stickerId: m.stickerId.toString(),
      glassObjectId: m.glassObjectId,
      mimeType: m.mimeType,
    })),
  };
}

async function buildPackPayload(packId: bigint): Promise<PackJobPayload> {
  const pack = await prisma.stickerPack.findUnique({
    where: { id: packId },
    include: {
      sheets: {
        orderBy: { sortOrder: "asc" },
        include: { sheet: true },
      },
    },
  });
  if (!pack) throw new Error("Missing pack");

  return {
    kind: JOB_TYPE.packEncode,
    packId: packId.toString(),
    slug: pack.slug,
    name: pack.name,
    prismId: await getPublicPrismId(),
    sheets: pack.sheets.map((ps) => ({
      sheetId: ps.sheet.id.toString(),
      status: ps.sheet.status,
      pngGlassObjectId: ps.sheet.pngGlassObjectId,
      pdfGlassObjectId: ps.sheet.pdfGlassObjectId,
    })),
  };
}
