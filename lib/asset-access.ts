import {
  collectAssetIds,
  remapAssetIds,
  type CompositionDocument,
} from "blob-editor/core";
import { canModerate } from "@/lib/capabilities";
import { createAssetFromBytes } from "@/lib/composition";
import { getGlass } from "@/lib/glass";
import { prisma } from "@/lib/prisma";
import { documentUsesAsset } from "@/lib/asset-refs";
import { canAccessSticker } from "@/lib/stickers";

type AssetUser = {
  id: bigint;
  role: string;
  accountStatus: string;
  glassPrivatePrismId: string | null;
};

/** The document names an original this member may not read. */
export class AssetAccessError extends Error {
  constructor() {
    super("One of the images in this sticker isn't available to you");
  }
}

const isStoredId = (id: string) => /^\d{1,18}$/.test(id);

/** Own upload, moderator, or part of the current design of a sticker the member can open. */
export async function canReadAsset(
  user: AssetUser,
  asset: { id: bigint; uploadedById: bigint },
): Promise<boolean> {
  if (asset.uploadedById === user.id || canModerate(user)) return true;

  const rows = await prisma.$queryRaw<{ sticker_id: bigint }[]>`
    SELECT c.sticker_id
    FROM compositions c
    JOIN composition_revisions cr ON cr.id = c.current_revision_id
    WHERE ${documentUsesAsset(asset.id)}
  `;
  if (!rows.length) return false;
  const stickers = await prisma.sticker.findMany({
    where: { id: { in: rows.map((r) => r.sticker_id) } },
    include: { blobber: { select: { userId: true } } },
  });
  return stickers.some((s) =>
    canAccessSticker(
      { ...s, blobberUserId: s.blobber?.userId ?? null },
      { viewerId: user.id, isAdmin: false },
    ),
  );
}

/**
 * Make every stored original in a document belong to the member saving it.
 * Own files stay as they are, files from a sticker they can open are copied, and anything else
 * is refused. Ids in `keep` (the sticker's previous revision) are left alone.
 */
export async function claimDocumentAssets(
  doc: CompositionDocument,
  user: AssetUser,
  keep: Iterable<string> = [],
): Promise<CompositionDocument> {
  const kept = new Set(keep);
  const ids = collectAssetIds(doc).filter((id) => isStoredId(id) && !kept.has(id));
  if (!ids.length) return doc;

  const found = await prisma.asset.findMany({
    where: { id: { in: ids.map(BigInt) } },
  });
  if (found.length !== ids.length) throw new AssetAccessError();

  const foreign = found.filter((a) => a.uploadedById !== user.id);
  // Check all of them before copying any.
  for (const a of foreign) {
    if (!(await canReadAsset(user, a))) throw new AssetAccessError();
  }

  const copies: Record<string, string> = {};
  for (const a of foreign) {
    const res = await getGlass().objects.download(a.glassObjectId);
    const copy = await createAssetFromBytes({
      userId: user.id,
      glassPrivatePrismId: user.glassPrivatePrismId,
      bytes: new Uint8Array(await res.arrayBuffer()),
      declaredMime: a.mimeType,
      width: a.width,
      height: a.height,
      durationMs: a.durationMs,
    });
    copies[a.id.toString()] = copy.id;
  }
  return remapAssetIds(doc, copies);
}
