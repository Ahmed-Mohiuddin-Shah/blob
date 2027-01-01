/** Host mute / no-audio sticker GIF matrix + leftover video cleanup. */

import { sniffHasAudioStream } from "blob-editor/core";
import { deleteGlassObjectBestEffort, getGlass } from "@/lib/glass";
import {
  MAX_GIF_BYTES,
  MAX_VIDEO_DURATION_MS,
  MEDIA_KIND,
  maxBytesForMime,
} from "@/lib/stickers";
import {
  MAX_MUTE_GIF_BYTES,
  MAX_MUTE_GIF_DURATION_MS,
} from "@/lib/library";
import { prisma } from "@/lib/prisma";

export function compositionMuteSource(documentJson: unknown): boolean {
  if (!documentJson || typeof documentJson !== "object") return false;
  const audio = (documentJson as { audio?: { mute_source?: unknown } | null })
    .audio;
  return !!audio && audio.mute_source === true;
}

export function stickerWantsMuteGif(opts: {
  documentJson: unknown;
  hasAudioStream: boolean | null;
}): boolean {
  if (compositionMuteSource(opts.documentJson)) return true;
  return opts.hasAudioStream === false;
}

export function stickerEncodeDurationMs(opts: {
  kind: string | null;
  muteGif: boolean;
}): number | undefined {
  if (opts.muteGif) return MAX_MUTE_GIF_DURATION_MS;
  if (opts.kind === "video") return MAX_VIDEO_DURATION_MS;
  return undefined;
}

export function stickerGifByteBudget(muteGif: boolean): number {
  return muteGif ? MAX_MUTE_GIF_BYTES : MAX_GIF_BYTES;
}

export function maxBytesForStickerMime(
  mime: string,
  muteGif: boolean,
): number {
  return maxBytesForMime(mime, muteGif);
}

/**
 * After a successful GIF encode, drop leftover `video` media when the
 * composition is muted or has no audio stream. Host must not classify
 * those stickers as VIDEO even if a silent MP4 is leftover.
 */
export async function dropLeftoverVideoIfMuteGif(
  stickerId: bigint,
  opts: { muteGif: boolean; gifReady: boolean },
): Promise<void> {
  if (!opts.muteGif || !opts.gifReady) return;
  const video = await prisma.mediaAsset.findUnique({
    where: { stickerId_kind: { stickerId, kind: MEDIA_KIND.video } },
  });
  if (!video) return;
  await deleteGlassObjectBestEffort(video.glassObjectId, video.glassPrismId);
  await prisma.mediaAsset.delete({ where: { id: video.id } });
}

/**
 * Sticker uploads used to be stored with `has_audio` false even when they had sound,
 * so a stored false is checked against the original file and corrected.
 * Null (unknown) when the file can't be read: callers must not drop the video then.
 */
async function verifyNoAudio(asset: {
  id: bigint;
  glassObjectId: string;
}): Promise<boolean | null> {
  try {
    const res = await getGlass().objects.download(asset.glassObjectId);
    const found = sniffHasAudioStream(new Uint8Array(await res.arrayBuffer()));
    if (found) {
      await prisma.asset.update({
        where: { id: asset.id },
        data: { hasAudio: true },
      });
    }
    return found;
  } catch (err) {
    console.error(`Audio check failed for asset ${asset.id}:`, err);
    return null;
  }
}

export async function sourceHasAudioStream(
  documentJson: unknown,
): Promise<boolean | null> {
  if (!documentJson || typeof documentJson !== "object") return null;
  const objects = (documentJson as { objects?: unknown }).objects;
  if (!Array.isArray(objects)) return null;
  for (const o of objects) {
    if (!o || typeof o !== "object") continue;
    const obj = o as { type?: string; kind?: string; asset_id?: string };
    if (obj.type !== "media" || obj.kind !== "video") continue;
    if (!obj.asset_id || !/^\d+$/.test(obj.asset_id)) return null;
    const asset = await prisma.asset.findUnique({
      where: { id: BigInt(obj.asset_id) },
      select: { id: true, hasAudio: true, glassObjectId: true },
    });
    if (!asset) return null;
    return asset.hasAudio || verifyNoAudio(asset);
  }
  return null;
}
