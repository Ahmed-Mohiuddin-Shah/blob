import { createHash } from "crypto";
import { getGlass } from "@/lib/glass";
import { prisma } from "@/lib/prisma";
import { ensurePrivatePrism } from "@/lib/private-prism";
import { detectUpload } from "@/lib/stickers";
import { looksLikeSvg, sanitizeSvg, svgDimensions } from "@/lib/svg-sanitize";
import {
  MAX_CLIP_BYTES,
  MAX_CLIP_LONG_EDGE,
  MAX_POST_SLIDE_BYTES,
  MAX_POST_SLIDE_LONG_EDGE,
  MAX_POSTER_LONG_EDGE,
  MAX_POSTER_PNG_BYTES,
  MAX_POSTER_SVG_BYTES,
  POSTER_FORMAT,
  longEdge,
} from "@/lib/library";
import { ratioBucket } from "@/lib/ratio-bucket";

export async function storeLibraryAsset(opts: {
  userId: bigint;
  glassPrivatePrismId: string | null;
  bytes: Uint8Array;
  mimeType: string;
  fileExtension: string;
  title: string;
  width?: number | null;
  height?: number | null;
  durationMs?: number | null;
  hasAudio?: boolean;
}): Promise<{ id: bigint; glassObjectId: string; glassPrismId: string }> {
  const prismId = await ensurePrivatePrism(
    opts.userId,
    opts.glassPrivatePrismId,
  );
  const glass = getGlass();
  const uploaded = await glass.objects.upload({
    prismId,
    file: opts.bytes,
    title: opts.title,
    filename: `asset.${opts.fileExtension}`,
  });
  const sha = createHash("sha256").update(opts.bytes).digest("hex");
  const asset = await prisma.asset.create({
    data: {
      uploadedById: opts.userId,
      sha256: sha,
      mimeType: opts.mimeType,
      fileExtension: opts.fileExtension,
      width: opts.width ?? null,
      height: opts.height ?? null,
      durationMs: opts.durationMs ?? null,
      hasAudio: opts.hasAudio ?? false,
      sizeBytes: BigInt(uploaded.size ?? opts.bytes.length),
      glassObjectId: uploaded.object_id,
      glassPrismId: prismId,
    },
  });
  return {
    id: asset.id,
    glassObjectId: asset.glassObjectId,
    glassPrismId: asset.glassPrismId,
  };
}

export async function ingestPosterFile(bytes: Uint8Array, declaredMime: string) {
  const mime = declaredMime.toLowerCase().split(";")[0]!.trim();
  if (
    mime === "image/svg+xml" ||
    mime === "image/svg" ||
    looksLikeSvg(bytes)
  ) {
    if (bytes.byteLength > MAX_POSTER_SVG_BYTES) {
      throw new Error("SVG too large (max 8 MiB)");
    }
    const clean = sanitizeSvg(bytes);
    const dims = svgDimensions(clean);
    const w = dims.width ?? 0;
    const h = dims.height ?? 0;
    if (w && h && longEdge(w, h) > MAX_POSTER_LONG_EDGE) {
      throw new Error("Poster long edge must be ≤ 3840");
    }
    return {
      bytes: clean,
      mimeType: "image/svg+xml",
      fileExtension: "svg",
      sourceFormat: POSTER_FORMAT.svg,
      width: dims.width,
      height: dims.height,
      ratioBucket: ratioBucket(w || 1, h || 1),
    };
  }

  const detected = detectUpload(bytes, declaredMime);
  if (!detected || detected.mime !== "image/png") {
    throw new Error("Poster must be PNG or SVG");
  }
  if (bytes.byteLength > MAX_POSTER_PNG_BYTES) {
    throw new Error("PNG too large (max 40 MiB)");
  }
  const sharp = (await import("sharp")).default;
  const meta = await sharp(Buffer.from(bytes)).metadata();
  const width = meta.width ?? 0;
  const height = meta.height ?? 0;
  if (!width || !height) throw new Error("Could not read PNG size");
  if (longEdge(width, height) > MAX_POSTER_LONG_EDGE) {
    throw new Error("Poster long edge must be ≤ 3840");
  }
  return {
    bytes,
    mimeType: "image/png",
    fileExtension: "png",
    sourceFormat: POSTER_FORMAT.png,
    width,
    height,
    ratioBucket: ratioBucket(width, height),
  };
}

export async function ingestSlideFile(bytes: Uint8Array, declaredMime: string) {
  const detected = detectUpload(bytes, declaredMime);
  if (
    !detected ||
    (detected.mime !== "image/png" &&
      detected.mime !== "image/jpeg" &&
      detected.mime !== "image/webp")
  ) {
    throw new Error("Slides must be PNG, JPEG, or WebP");
  }
  if (bytes.byteLength > MAX_POST_SLIDE_BYTES) {
    throw new Error("Slide too large (max 20 MiB)");
  }
  const sharp = (await import("sharp")).default;
  const meta = await sharp(Buffer.from(bytes)).metadata();
  const width = meta.width ?? 0;
  const height = meta.height ?? 0;
  if (!width || !height) throw new Error("Could not read slide size");
  if (longEdge(width, height) > MAX_POST_SLIDE_LONG_EDGE) {
    throw new Error("Slide long edge must be ≤ 3840");
  }
  return {
    bytes,
    mimeType: detected.mime,
    fileExtension: detected.ext,
    width,
    height,
  };
}

export function assertClipUpload(bytes: Uint8Array, declaredMime: string) {
  const detected = detectUpload(bytes, declaredMime);
  if (!detected || detected.kind !== "video") {
    throw new Error("Clip must be MP4 video");
  }
  if (bytes.byteLength > MAX_CLIP_BYTES) {
    throw new Error("Clip too large (max 80 MiB)");
  }
  return detected;
}

export { MAX_CLIP_LONG_EDGE };
