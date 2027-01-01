import { beforeEach, describe, expect, it, vi } from "vitest";

const row = vi.fn();
vi.mock("@/lib/prisma", () => ({
  prisma: {
    sticker: { findUnique: () => row() },
    clip: { findUnique: () => row() },
  },
}));

const live = {
  id: BigInt(1),
  slug: "s",
  title: "T",
  description: null,
  keywords: null,
  alternateNames: null,
  tags: [],
  category: null,
  blobber: null,
  blobberId: null,
  media: [],
  moderationStatus: "approved",
  visibility: "public",
  processingStatus: "ready",
  searchMetaStatus: "enriching",
  aiCaption: "live text",
  aiScenario: null,
  aiVisualTags: '["CAT"]',
  aiTranscript: "hello",
  aiMetaDraft: { caption: "draft text", scenario: "", tags: ["DRAFT"] },
  hasAudio: true,
  likesCount: BigInt(0),
  collectionMembershipCount: BigInt(0),
  printMembershipCount: BigInt(0),
  popularityScore: BigInt(0),
  publishedAt: null,
  createdAt: new Date(0),
};

describe("search documents", () => {
  beforeEach(() => row.mockReset());

  it("keeps an item indexed with its live text while a new draft is pending", async () => {
    const { buildStickerSearchDoc } = await import("@/lib/search/documents");
    for (const searchMetaStatus of ["none", "enriching", "pending_search_meta", "stale"]) {
      row.mockResolvedValue({ ...live, searchMetaStatus });
      const doc = await buildStickerSearchDoc(BigInt(1));
      expect(doc?.aiCaption).toBe("live text");
      expect(JSON.stringify(doc)).not.toMatch(/draft/i);
    }
  });

  it("leaves out items that are not public, approved and ready", async () => {
    const { buildClipSearchDoc } = await import("@/lib/search/documents");
    for (const hidden of [
      { visibility: "private" },
      { moderationStatus: "pending_review" },
      { processingStatus: "processing" },
    ]) {
      row.mockResolvedValue({ ...live, ...hidden });
      expect(await buildClipSearchDoc(BigInt(1))).toBeNull();
    }
  });

  it("gives a long collection every title before any caption", async () => {
    const { memberText } = await import("@/lib/search/documents");
    const members = Array.from({ length: 60 }, (_, i) => ({
      title: `title${i}`,
      aiCaption: "long caption ".repeat(40),
      aiScenario: null,
      aiVisualTags: null,
    }));
    expect(memberText(members)).toContain("title59");
  });
});
