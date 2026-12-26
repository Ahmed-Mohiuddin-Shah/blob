import { describe, expect, it } from "vitest";
import { RATIO_BUCKET, ratioBucket } from "@/lib/ratio-bucket";
import { looksLikeSvg, sanitizeSvg } from "@/lib/svg-sanitize";
import {
  libraryCategoryJson,
  paginateSearchHits,
  SEARCH_PAGE_SIZE,
} from "@/lib/library";
import { homeClipRefs, homeFeaturedIds } from "@/lib/landing";
import {
  collectionWhatsAppItems,
  whatsappPackCountError,
} from "@/lib/collection-whatsapp";
import { COLLECTION_ITEM } from "@/lib/collections";
import {
  compositionMuteSource,
  stickerGifByteBudget,
  stickerWantsMuteGif,
} from "@/lib/mute-gif";
import { mixFederatedPage } from "@/lib/search/query";
import { MAX_GIF_BYTES, maxBytesForMime } from "@/lib/stickers";
import { MAX_MUTE_GIF_BYTES } from "@/lib/library";

describe("ratio buckets", () => {
  it("matches named ratios within ~2%", () => {
    expect(ratioBucket(1080, 1920)).toBe(RATIO_BUCKET.r9x16);
    expect(ratioBucket(1920, 1080)).toBe(RATIO_BUCKET.r16x9);
    expect(ratioBucket(900, 1200)).toBe(RATIO_BUCKET.r3x4);
    expect(ratioBucket(1200, 900)).toBe(RATIO_BUCKET.r4x3);
    expect(ratioBucket(1000, 1000)).toBe(RATIO_BUCKET.r1x1);
    expect(ratioBucket(2100, 900)).toBe(RATIO_BUCKET.r21x9);
  });

  it("falls back to Other outside the 2% window", () => {
    expect(ratioBucket(1000, 1400)).toBe(RATIO_BUCKET.other);
  });
});

describe("libraryCategoryJson", () => {
  it("stringifies BigInt ids so NextResponse.json can serialize them", () => {
    const raw = { id: BigInt(1), name: "Memes", slug: "memes" };
    expect(() => JSON.stringify({ category: raw })).toThrow(/BigInt/);
    expect(JSON.parse(JSON.stringify({ category: libraryCategoryJson(raw) }))).toEqual({
      category: { id: "1", name: "Memes", slug: "memes" },
    });
    expect(libraryCategoryJson(null)).toBeNull();
  });
});

describe("SVG sanitize", () => {
  const enc = (s: string) => new TextEncoder().encode(s);

  it("keeps a plain svg", () => {
    const out = sanitizeSvg(enc(`<svg xmlns="http://www.w3.org/2000/svg" width="10" height="20"></svg>`));
    expect(looksLikeSvg(out)).toBe(true);
  });

  it("strips script and rejects leftover javascript", () => {
    const cleaned = sanitizeSvg(
      enc(`<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><rect /></svg>`),
    );
    expect(new TextDecoder().decode(cleaned)).not.toMatch(/script/i);
    expect(() => sanitizeSvg(enc("not svg"))).toThrow(/Not an SVG/);
    expect(() => sanitizeSvg(enc(""))).toThrow(/empty/);
  });
});

describe("search pagination", () => {
  it("returns more than 5 hits on a page of 24", () => {
    const hits = Array.from({ length: 30 }, (_, i) => i);
    const page = paginateSearchHits(hits, 0);
    expect(SEARCH_PAGE_SIZE).toBe(24);
    expect(page.items.length).toBeGreaterThan(5);
    expect(page.items).toHaveLength(24);
    expect(page.nextOffset).toBe(24);
  });

  it("mixes federated indexes into one page", () => {
    const mixed = mixFederatedPage(
      [
        { index: "stickers", id: "1" },
        { index: "stickers", id: "2" },
        { index: "posters", id: "9" },
        { index: "clips", id: "clip-3" },
      ],
      3,
    );
    expect(mixed.map((h) => h.id)).toEqual(["1", "9", "clip-3"]);
  });
});

describe("landing fallback", () => {
  const rows = (...ids: number[]) => ids.map((id) => ({ id: BigInt(id) }));
  const ids = (...n: number[]) => n.map(BigInt);

  it("uses latest posters when the featured list is empty", () => {
    expect(homeFeaturedIds([], [], rows(7, 6, 5), 6)).toEqual(ids(7, 6, 5));
  });

  it("mixes latest clips and posts when featured clips are empty", () => {
    expect(
      homeClipRefs(
        [],
        [],
        [
          { kind: "clip", id: BigInt(2) },
          { kind: "post", id: BigInt(8) },
        ],
        6,
      ),
    ).toEqual([
      { kind: "clip", id: BigInt(2) },
      { kind: "post", id: BigInt(8) },
    ]);
  });
});

describe("WhatsApp collection slides", () => {
  it("keeps stickers and post slides, still 3–30", () => {
    const items = collectionWhatsAppItems([
      { subjectType: COLLECTION_ITEM.sticker, subjectId: BigInt(1) },
      { subjectType: COLLECTION_ITEM.postSlide, subjectId: BigInt(2) },
      { subjectType: COLLECTION_ITEM.poster, subjectId: BigInt(3) },
      { subjectType: COLLECTION_ITEM.clip, subjectId: BigInt(4) },
    ]);
    expect(items).toEqual([
      { subjectType: "sticker", subjectId: "1" },
      { subjectType: "post_slide", subjectId: "2" },
    ]);
    expect(whatsappPackCountError(2)).toMatch(/3/);
    expect(whatsappPackCountError(3)).toBeNull();
    expect(whatsappPackCountError(30)).toBeNull();
    expect(whatsappPackCountError(31)).toMatch(/30/);
  });
});

describe("mute GIF matrix", () => {
  it("treats mute_source and missing audio as GIF", () => {
    expect(compositionMuteSource({ audio: { mute_source: true } })).toBe(true);
    expect(
      stickerWantsMuteGif({
        documentJson: { audio: { mute_source: true } },
        hasAudioStream: true,
      }),
    ).toBe(true);
    expect(
      stickerWantsMuteGif({ documentJson: {}, hasAudioStream: false }),
    ).toBe(true);
    expect(
      stickerWantsMuteGif({
        documentJson: { audio: { mute_source: false } },
        hasAudioStream: true,
      }),
    ).toBe(false);
    expect(stickerGifByteBudget(true)).toBe(MAX_MUTE_GIF_BYTES);
    expect(stickerGifByteBudget(false)).toBe(MAX_GIF_BYTES);
    expect(maxBytesForMime("image/gif")).toBe(MAX_GIF_BYTES);
    expect(maxBytesForMime("image/gif", true)).toBe(MAX_MUTE_GIF_BYTES);
  });
});
