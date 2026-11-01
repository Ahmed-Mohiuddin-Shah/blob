import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { getSession } from "@/lib/auth";
import { canModerate } from "@/lib/capabilities";
import { getGlass } from "@/lib/glass";
import { prisma } from "@/lib/prisma";
import { runVisualSearch } from "@/lib/search/run-visual";
import { pickSimilarStickerItems } from "@/lib/search/similar";
import {
  isStillImageMime,
  MEDIA_ASSET_STATUS,
  MEDIA_KIND,
  PROCESSING_STATUS,
} from "@/lib/stickers";

async function requireAdminUser() {
  const reqHeaders = await headers();
  const session = await getSession(
    new Request("http://localhost", { headers: reqHeaders }),
  );
  if (!session?.user?.id) return null;
  const user = await prisma.user.findUnique({
    where: { id: BigInt(session.user.id) },
  });
  if (
    !user ||
    !canModerate({ role: user.role, accountStatus: user.accountStatus })
  ) {
    return null;
  }
  return user;
}

function pickStillAsset(
  media: {
    kind: string;
    status: string | null;
    mimeType: string | null;
    glassObjectId: string;
  }[],
) {
  const ready = (m: (typeof media)[number]) =>
    !m.status || m.status === MEDIA_ASSET_STATUS.ready;
  const readyStill = (m: (typeof media)[number]) =>
    ready(m) && isStillImageMime(m.mimeType);

  for (const kind of [
    MEDIA_KIND.thumbnail,
    MEDIA_KIND.chat,
    MEDIA_KIND.image,
    MEDIA_KIND.gif,
    MEDIA_KIND.og,
  ] as const) {
    const asset = media.find((m) => m.kind === kind && readyStill(m));
    if (asset) return asset;
  }
  return null;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const admin = await requireAdminUser();
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let stickerId: bigint;
  try {
    stickerId = BigInt(id);
  } catch {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const sticker = await prisma.sticker.findUnique({
    where: { id: stickerId },
    include: { media: true },
  });
  if (!sticker) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (sticker.processingStatus !== PROCESSING_STATUS.ready) {
    return NextResponse.json({ items: [] });
  }

  const asset = pickStillAsset(sticker.media);
  if (!asset?.glassObjectId) {
    return NextResponse.json({ items: [] });
  }

  try {
    const glass = getGlass();
    const res = await glass.objects.download(asset.glassObjectId);
    const buf = Buffer.from(await res.arrayBuffer());
    const mime = asset.mimeType || "image/png";
    const result = await runVisualSearch({
      media: { mime, data: buf.toString("base64") },
      limit: 5,
      filter: `id != "${stickerId.toString()}"`,
    });
    const items = pickSimilarStickerItems(
      result.hits,
      stickerId.toString(),
      5,
    );
    return NextResponse.json({ items });
  } catch {
    // ponytail: Meili/CLIP/Glass blips → empty row, don't block moderation
    return NextResponse.json({ items: [] });
  }
}
