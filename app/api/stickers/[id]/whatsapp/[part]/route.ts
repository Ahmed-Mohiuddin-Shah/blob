import { NextResponse } from "next/server";
import { canModerate } from "@/lib/capabilities";
import { getGlass, getPublicPrismId, glassPublicObjectUrl } from "@/lib/glass";
import { findByIdOrSlug } from "@/lib/id-or-slug";
import { prisma } from "@/lib/prisma";
import { sessionUser } from "@/lib/session-user";
import {
  canAccessSticker,
  isPublicBrowseable,
  isStillImageMime,
  MEDIA_ASSET_STATUS,
  MEDIA_KIND,
} from "@/lib/stickers";
import {
  BusyError,
  CONTENT_TYPE,
  NoSoundError,
  PARTS,
  parseTrim,
  whatsappFile,
  type Part,
} from "@/lib/whatsapp-sticker";

export const runtime = "nodejs";
export const maxDuration = 120;

const PUBLIC_CACHE =
  "public, max-age=604800, s-maxage=604800, stale-while-revalidate=2592000";

/**
 * Files for a WhatsApp sticker pack. `animation` and `sound` take `start` and
 * `length` in seconds; `strip` is a row of frames for picking them.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string; part: string }> },
) {
  const { id, part: rawPart } = await context.params;
  const part = PARTS.find((p) => p === rawPart) as Part | undefined;
  if (!part) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const trim = parseTrim(new URL(request.url).searchParams);
  if (!trim) {
    return NextResponse.json(
      { error: "A clip can be 0.5 to 10 seconds long" },
      { status: 400 },
    );
  }

  const sticker = await findByIdOrSlug(id, (where) =>
    prisma.sticker.findUnique({
      where,
      include: { media: true, blobber: { select: { userId: true } } },
    }),
  );
  const user = await sessionUser();
  const isAdmin =
    !!user && canModerate({ role: user.role, accountStatus: user.accountStatus });
  if (
    !sticker ||
    !canAccessSticker(
      { ...sticker, blobberUserId: sticker.blobber?.userId ?? null },
      { viewerId: user?.id ?? null, isAdmin },
    )
  ) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const ready = sticker.media.filter((m) => m.status === MEDIA_ASSET_STATUS.ready);
  const video = ready.find((m) => m.kind === MEDIA_KIND.video);
  const source =
    video ??
    ready.find((m) => m.kind === MEDIA_KIND.gif) ??
    ready.find((m) => m.kind === MEDIA_KIND.image && isStillImageMime(m.mimeType));
  if (!source || (part === "sound" && !video?.hasAudio)) {
    return NextResponse.json(
      { error: part === "sound" ? "No sound" : "No media" },
      { status: 404 },
    );
  }

  const isPublic = isPublicBrowseable(sticker);
  const load = async () => {
    const open =
      isPublic &&
      (await getPublicPrismId().catch(() => null)) === source.glassPrismId;
    const res = open
      ? await fetch(glassPublicObjectUrl(source.glassObjectId))
      : await getGlass().objects.download(source.glassObjectId);
    if (!res.ok) throw new Error(`Download failed: ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  };

  try {
    const bytes = await whatsappFile({
      part,
      sourceId: source.glassObjectId,
      mime: source.mimeType,
      trim,
      load,
    });
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": CONTENT_TYPE[part],
        "Cache-Control": isPublic ? PUBLIC_CACHE : "private, max-age=60",
      },
    });
  } catch (err) {
    if (err instanceof BusyError) {
      return NextResponse.json(
        { error: "Busy. Try again in a moment." },
        { status: 503, headers: { "Retry-After": "5" } },
      );
    }
    if (err instanceof NoSoundError) {
      return NextResponse.json({ error: "No sound" }, { status: 404 });
    }
    console.error("WhatsApp conversion failed:", err);
    return NextResponse.json({ error: "Could not convert" }, { status: 502 });
  }
}
