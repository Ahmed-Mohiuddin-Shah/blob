/**
 * Runs against a real Postgres, because the rules depend on how it matches jsonb.
 * TEST_DATABASE_URL must point at a throwaway database with migrations applied.
 */
import { randomUUID } from "node:crypto";
import { createFromSource, type CompositionDocument } from "blob-editor/core";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
const deleted: string[] = [];
vi.mock("@/lib/glass", async (original) => ({
  ...(await original<typeof import("@/lib/glass")>()),
  getGlass: () => ({
    objects: {
      download: async () => new Response(PNG),
      upload: async () => ({ object_id: randomUUID(), size: PNG.length }),
    },
  }),
  deleteGlassObjectBestEffort: async (id: string) => {
    deleted.push(id);
  },
}));
vi.mock("@/lib/search/sync", () => ({ deleteStickerSearch: async () => {} }));

describe.skipIf(!url)("asset access", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let access: typeof import("@/lib/asset-access");
  let owner: Awaited<ReturnType<typeof makeUser>>;
  let other: Awaited<ReturnType<typeof makeUser>>;

  async function makeUser() {
    const tag = randomUUID().slice(0, 12);
    const group = await prisma.appGroup.upsert({
      where: { key: "public" },
      create: {
        key: "public",
        name: "Public",
        minVersion: "0.0.0+0",
        latestVersion: "0.0.0+0",
      },
      update: {},
    });
    return prisma.user.create({
      data: {
        zitadelId: tag,
        username: tag,
        displayName: tag,
        email: `${tag}@example.test`,
        role: "member",
        glassPrivatePrismId: randomUUID(),
        appGroupId: group.id,
      },
    });
  }
  const makeAsset = (uploadedById: bigint) =>
    prisma.asset.create({
      data: {
        uploadedById,
        mimeType: "image/png",
        fileExtension: "png",
        glassObjectId: randomUUID(),
        glassPrismId: randomUUID(),
      },
    });
  async function makeSticker(
    userId: bigint,
    document: CompositionDocument,
    visibility = "public",
  ) {
    const sticker = await prisma.sticker.create({
      data: {
        title: "t",
        slug: randomUUID(),
        createdById: userId,
        uploadedById: userId,
        visibility,
        moderationStatus: "approved",
        processingStatus: "ready",
      },
    });
    const composition = await prisma.composition.create({
      data: { stickerId: sticker.id, ownerId: userId },
    });
    const revision = await prisma.compositionRevision.create({
      data: {
        compositionId: composition.id,
        revision: 1,
        documentJson: document as object,
        createdById: userId,
      },
    });
    await prisma.composition.update({
      where: { id: composition.id },
      data: { currentRevisionId: revision.id },
    });
    return sticker;
  }
  const docWith = (assetId: bigint, maskId?: bigint): CompositionDocument => {
    const doc = createFromSource(String(assetId), 10, 10);
    const media = doc.objects[0]!;
    return {
      ...doc,
      objects: [
        media.type === "media" && maskId
          ? { ...media, mask_asset_id: String(maskId) }
          : media,
      ],
    };
  };

  beforeAll(async () => {
    ({ prisma } = await import("@/lib/prisma"));
    access = await import("@/lib/asset-access");
    owner = await makeUser();
    other = await makeUser();
  });
  afterAll(() => prisma.$disconnect());

  it("lets members read the image and mask of a public sticker, not of a private one", async () => {
    const [img, mask, hidden] = await Promise.all([
      makeAsset(owner.id),
      makeAsset(owner.id),
      makeAsset(owner.id),
    ]);
    await makeSticker(owner.id, docWith(img.id, mask.id));
    await makeSticker(owner.id, docWith(hidden.id), "private");
    expect(await access.canReadAsset(other, img)).toBe(true);
    expect(await access.canReadAsset(other, mask)).toBe(true);
    expect(await access.canReadAsset(other, hidden)).toBe(false);
    expect(await access.canReadAsset(owner, hidden)).toBe(true);
  });

  it("copies another member's files on save, and keeps your own", async () => {
    const theirs = await makeAsset(owner.id);
    await makeSticker(owner.id, docWith(theirs.id));
    const mine = await makeAsset(other.id);
    const claimed = await access.claimDocumentAssets(
      docWith(theirs.id, mine.id),
      other,
    );
    const media = claimed.objects[0]!;
    if (media.type !== "media") throw new Error("no media");
    expect(media.asset_id).not.toBe(String(theirs.id));
    expect(media.mask_asset_id).toBe(String(mine.id));
    const copy = await prisma.asset.findUniqueOrThrow({
      where: { id: BigInt(media.asset_id) },
    });
    expect(copy.uploadedById).toBe(other.id);
  });

  it("refuses private or unknown files", async () => {
    const hidden = await makeAsset(owner.id);
    await expect(
      access.claimDocumentAssets(docWith(hidden.id), other),
    ).rejects.toThrow(access.AssetAccessError);
    await expect(
      access.claimDocumentAssets(docWith(BigInt("999999999999")), other),
    ).rejects.toThrow(access.AssetAccessError);
    // Already part of the sticker being edited.
    const kept = docWith(hidden.id);
    expect(
      await access.claimDocumentAssets(kept, other, [String(hidden.id)]),
    ).toEqual(kept);
  });

  it("deleting a sticker keeps files another sticker still uses", async () => {
    const { purgeSticker } = await import("@/lib/sticker-reject");
    const shared = await makeAsset(owner.id);
    const alone = await makeAsset(owner.id);
    const parent = await makeSticker(owner.id, docWith(shared.id, alone.id));
    await makeSticker(other.id, docWith(shared.id));
    await purgeSticker(parent.id);
    expect(deleted).toContain(alone.glassObjectId);
    expect(deleted).not.toContain(shared.glassObjectId);
    expect(await prisma.asset.findUnique({ where: { id: shared.id } })).not.toBeNull();
  });
});
