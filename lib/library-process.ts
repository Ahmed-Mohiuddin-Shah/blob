import { mkdtemp, readFile, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { createHash } from "crypto";
import { getGlass } from "@/lib/glass";
import { colourFixArgs, probeDurationSec, resolveFfmpeg, run } from "@/lib/ffmpeg";
import {
  MAX_CLIP_DURATION_MS,
  MAX_CLIP_LONG_EDGE,
  POSTER_FORMAT,
  longEdge,
} from "@/lib/library";
import { prisma } from "@/lib/prisma";
import {
  appendProcessingLog,
  PROCESSING_SUBJECT,
} from "@/lib/processing-log";
import { PROCESSING_STATUS } from "@/lib/stickers";
import { enqueueJob } from "@/lib/jobs/enqueue";
import { JOB_TYPE } from "@/lib/jobs/types";

function sha256Hex(buf: Uint8Array): string {
  return createHash("sha256").update(buf).digest("hex");
}

async function downloadAsset(assetId: bigint): Promise<{
  bytes: Uint8Array;
  mimeType: string;
  prismId: string;
}> {
  const asset = await prisma.asset.findUnique({ where: { id: assetId } });
  if (!asset) throw new Error("Missing original asset");
  const glass = getGlass();
  const res = await glass.objects.download(asset.glassObjectId);
  return {
    bytes: new Uint8Array(await res.arrayBuffer()),
    mimeType: asset.mimeType,
    prismId: asset.glassPrismId,
  };
}

async function uploadDerivative(
  prismId: string,
  bytes: Uint8Array,
  title: string,
  ext: string,
) {
  const glass = getGlass();
  const up = await glass.objects.upload({
    prismId,
    file: bytes,
    title,
    filename: `${title}.${ext}`,
    fileExtension: ext,
  });
  return { objectId: up.object_id, prismId, sha: sha256Hex(bytes) };
}

export function enqueuePosterProcess(id: bigint) {
  enqueueJob(JOB_TYPE.posterProcess, id);
}
export function enqueueClipEncode(id: bigint) {
  enqueueJob(JOB_TYPE.clipEncode, id);
}
export function enqueuePostThumbs(id: bigint) {
  enqueueJob(JOB_TYPE.postThumbs, id);
}

export async function processPoster(posterId: bigint): Promise<void> {
  const poster = await prisma.poster.findUnique({ where: { id: posterId } });
  if (!poster) return;
  try {
    const orig = await downloadAsset(poster.originalAssetId);
    const sharp = (await import("sharp")).default;
    const input = Buffer.from(orig.bytes);
    const thumb = await sharp(input, {
      density: poster.sourceFormat === POSTER_FORMAT.svg ? 144 : undefined,
    })
      .resize({ width: 512, height: 512, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
    const display = await sharp(input, {
      density: poster.sourceFormat === POSTER_FORMAT.svg ? 144 : undefined,
    })
      .resize({
        width: 1920,
        height: 1920,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 86 })
      .toBuffer();

    const thumbUp = await uploadDerivative(
      orig.prismId,
      new Uint8Array(thumb),
      `${poster.slug}-thumbnail`,
      "webp",
    );
    const displayUp = await uploadDerivative(
      orig.prismId,
      new Uint8Array(display),
      `${poster.slug}-display`,
      "webp",
    );

    let width = poster.width;
    let height = poster.height;
    if (!width || !height) {
      const meta = await sharp(input).metadata();
      width = meta.width ?? width;
      height = meta.height ?? height;
    }

    await prisma.poster.update({
      where: { id: posterId },
      data: {
        width,
        height,
        thumbnailGlassObjectId: thumbUp.objectId,
        thumbnailGlassPrismId: thumbUp.prismId,
        thumbnailMimeType: "image/webp",
        displayGlassObjectId: displayUp.objectId,
        displayGlassPrismId: displayUp.prismId,
        displayMimeType: "image/webp",
        processingStatus: PROCESSING_STATUS.ready,
        processingError: null,
      },
    });
    const { syncPosterSearch } = await import("@/lib/search/sync");
    syncPosterSearch(posterId);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Poster process failed";
    await prisma.poster.update({
      where: { id: posterId },
      data: {
        processingStatus: PROCESSING_STATUS.failed,
        processingError: message.slice(0, 2000),
      },
    });
    await appendProcessingLog({
      subjectType: PROCESSING_SUBJECT.poster,
      subjectId: posterId,
      subjectTitle: poster.title,
      message,
    });
    throw err;
  }
}

function ffmpegHasAudio(stderr: string): boolean {
  return /Audio:\s/i.test(stderr);
}

function ffmpegSize(stderr: string): { width: number; height: number } | null {
  const m = /Video:.*?\s(\d{2,5})x(\d{2,5})/.exec(stderr);
  if (!m) return null;
  return { width: Number(m[1]), height: Number(m[2]) };
}

export async function processClip(clipId: bigint): Promise<void> {
  const clip = await prisma.clip.findUnique({ where: { id: clipId } });
  if (!clip) return;
  const dir = await mkdtemp(join(tmpdir(), "blob-clip-"));
  const inPath = join(dir, "in.mp4");
  const outPath = join(dir, "out.mp4");
  const thumbPath = join(dir, "thumb.jpg");
  try {
    const orig = await downloadAsset(clip.originalAssetId);
    await writeFile(inPath, orig.bytes);
    const ffmpeg = await resolveFfmpeg();
    const probe = await run(ffmpeg, ["-i", inPath]);
    const durationSec = await probeDurationSec(inPath, ffmpeg);
    const durationMs = Math.round(durationSec * 1000);
    if (durationMs > MAX_CLIP_DURATION_MS + 250) {
      throw new Error("Clip longer than 90s");
    }
    const size = ffmpegSize(probe.stderr);
    if (size && longEdge(size.width, size.height) > MAX_CLIP_LONG_EDGE) {
      throw new Error("Clip long edge must be ≤ 3840");
    }
    const hasAudio = ffmpegHasAudio(probe.stderr);
    const input = [...colourFixArgs(probe.stderr), "-i", inPath];
    const audioArgs = hasAudio ? ["-c:a", "aac", "-b:a", "128k"] : ["-an"];
    const enc = await run(
      ffmpeg,
      [
        "-y",
        ...input,
        "-t",
        "90",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        ...audioArgs,
        outPath,
      ],
      120_000,
    );
    if (enc.code !== 0) throw new Error(enc.stderr.slice(-400) || "Clip encode failed");
    const thumb = await run(ffmpeg, [
      "-y",
      ...input,
      "-frames:v",
      "1",
      "-q:v",
      "3",
      thumbPath,
    ]);
    if (thumb.code !== 0) throw new Error("Clip thumbnail failed");

    const playback = new Uint8Array(await readFile(outPath));
    const thumbBytes = new Uint8Array(await readFile(thumbPath));
    const playUp = await uploadDerivative(
      orig.prismId,
      playback,
      `${clip.slug}-playback`,
      "mp4",
    );
    const thumbUp = await uploadDerivative(
      orig.prismId,
      thumbBytes,
      `${clip.slug}-thumbnail`,
      "jpg",
    );

    await prisma.asset.update({
      where: { id: clip.originalAssetId },
      data: {
        hasAudio,
        durationMs,
        width: size?.width ?? clip.width,
        height: size?.height ?? clip.height,
      },
    });

    await prisma.clip.update({
      where: { id: clipId },
      data: {
        width: size?.width ?? clip.width,
        height: size?.height ?? clip.height,
        durationMs,
        hasAudio,
        playbackGlassObjectId: playUp.objectId,
        playbackGlassPrismId: playUp.prismId,
        playbackMimeType: "video/mp4",
        playbackSizeBytes: BigInt(playback.byteLength),
        thumbnailGlassObjectId: thumbUp.objectId,
        thumbnailGlassPrismId: thumbUp.prismId,
        thumbnailMimeType: "image/jpeg",
        processingStatus: PROCESSING_STATUS.ready,
        processingError: null,
      },
    });
    const { syncClipSearch } = await import("@/lib/search/sync");
    syncClipSearch(clipId);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Clip encode failed";
    await prisma.clip.update({
      where: { id: clipId },
      data: {
        processingStatus: PROCESSING_STATUS.failed,
        processingError: message.slice(0, 2000),
      },
    });
    await appendProcessingLog({
      subjectType: PROCESSING_SUBJECT.clip,
      subjectId: clipId,
      subjectTitle: clip.title,
      message,
    });
    throw err;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function processPostThumbs(postId: bigint): Promise<void> {
  const post = await prisma.post.findUnique({
    where: { id: postId },
    include: { slides: { orderBy: { sortOrder: "asc" } } },
  });
  if (!post) return;
  try {
    const sharp = (await import("sharp")).default;
    for (const slide of post.slides) {
      const orig = await downloadAsset(slide.originalAssetId);
      const thumb = await sharp(Buffer.from(orig.bytes))
        .resize({
          width: 512,
          height: 512,
          fit: "inside",
          withoutEnlargement: true,
        })
        .webp({ quality: 82 })
        .toBuffer();
      const up = await uploadDerivative(
        orig.prismId,
        new Uint8Array(thumb),
        `${post.slug}-slide-${slide.sortOrder}`,
        "webp",
      );
      await prisma.postSlide.update({
        where: { id: slide.id },
        data: {
          thumbnailGlassObjectId: up.objectId,
          thumbnailGlassPrismId: up.prismId,
          thumbnailMimeType: "image/webp",
        },
      });
    }
    await prisma.post.update({
      where: { id: postId },
      data: {
        processingStatus: PROCESSING_STATUS.ready,
        processingError: null,
      },
    });
    const { syncPostSearch } = await import("@/lib/search/sync");
    syncPostSearch(postId);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Post thumbs failed";
    await prisma.post.update({
      where: { id: postId },
      data: {
        processingStatus: PROCESSING_STATUS.failed,
        processingError: message.slice(0, 2000),
      },
    });
    await appendProcessingLog({
      subjectType: PROCESSING_SUBJECT.post,
      subjectId: postId,
      subjectTitle: post.title,
      message,
    });
    throw err;
  }
}
