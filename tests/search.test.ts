import { describe, expect, it } from "vitest";
import { SEARCH_META_STATUS } from "../lib/search/constants";
import { MEILI_EMBEDDER, MEILI_INDEX } from "../lib/meili/indexes";
import { JOB_TYPE, JOB_TYPES } from "../lib/jobs/types";
import { isMeiliConfigured } from "../lib/meili/client";
import { printSearchDocId } from "../lib/search/documents";
import { pickSearchEnrichMedia } from "../lib/search/enrich";
import { pickSimilarStickerItems } from "../lib/search/similar";
import { visionImageBase64 } from "../lib/search/vision-image";
import {
  parseVisionEnrichResult,
  structureEnrichPrompt,
  visionDescribePrompt,
  visionPromptFamily,
  VISION_DESCRIBE_PROMPT,
} from "../lib/search/vision-parse";
import { MEDIA_KIND } from "../lib/stickers";

describe("search constants", () => {
  it("exposes search meta statuses", () => {
    expect(SEARCH_META_STATUS.pendingSearchMeta).toBe("pending_search_meta");
    expect(SEARCH_META_STATUS.approved).toBe("approved");
  });

  it("registers search_enrich job type", () => {
    expect(JOB_TYPE.searchEnrich).toBe("search_enrich");
    expect(JOB_TYPES).toContain("search_enrich");
  });

  it("registers catalog_reindex as app-local job type", () => {
    expect(JOB_TYPE.catalogReindex).toBe("catalog_reindex");
    expect(JOB_TYPES).toContain("catalog_reindex");
  });

  it("names meili indexes and embedders", () => {
    expect(MEILI_INDEX.stickers).toBe("stickers");
    expect(MEILI_EMBEDDER.image).toBe("image");
  });

  it("pickSimilarStickerItems drops self/non-stickers and caps at 5", () => {
    const items = pickSimilarStickerItems(
      [
        { index: "stickers", id: "9", slug: "self", title: "Self" },
        { index: "collections", id: "1", slug: "c", title: "Coll" },
        { index: "stickers", id: "1", slug: "a", title: "A" },
        { index: "stickers", id: "2", slug: "b", title: "B" },
        { index: "stickers", id: "3", slug: "c", title: "C" },
        { index: "stickers", id: "4", slug: "d", title: "D" },
        { index: "stickers", id: "5", slug: "e", title: "E" },
        { index: "stickers", id: "6", slug: "f", title: "F" },
      ],
      "9",
      5,
    );
    expect(items.map((i) => i.id)).toEqual(["1", "2", "3", "4", "5"]);
    expect(items[0]?.thumbUrl).toBe("/api/stickers/1/media/thumbnail");
  });

  it("rrf-merges image + text hit lists", async () => {
    const { mergeRrfHits } = await import("../lib/search/query");
    const image = [
      { index: "stickers", id: "1" },
      { index: "stickers", id: "2" },
      { index: "stickers", id: "3" },
    ];
    const text = [
      { index: "stickers", id: "3" },
      { index: "stickers", id: "1" },
      { index: "collections", id: "9" },
    ];
    const merged = mergeRrfHits([image, text], 4);
    expect(merged.map((h) => h.id)).toEqual(["1", "3", "2", "9"]);
  });

  it("exports scoped search separate from federated (full limit path)", async () => {
    const q = await import("../lib/search/query");
    expect(typeof q.meiliScopedSearch).toBe("function");
    expect(typeof q.meiliFederatedSearch).toBe("function");
    expect(typeof q.relatedStickers).toBe("function");
  });

  it("treats empty MEILI_HOST as unconfigured", () => {
    const prev = process.env.MEILI_HOST;
    delete process.env.MEILI_HOST;
    expect(isMeiliConfigured()).toBe(false);
    if (prev !== undefined) process.env.MEILI_HOST = prev;
  });

  it("uses hyphen print doc ids (Meili-safe)", () => {
    expect(printSearchDocId("sheet", BigInt(7))).toBe("sheet-7");
    expect(printSearchDocId("pack", "3")).toBe("pack-3");
  });

  it("uses plain vision prompt and agent structure prompt", () => {
    expect(visionPromptFamily("moondream")).toBe("moondream");
    expect(visionPromptFamily("moondream:latest")).toBe("moondream");
    expect(visionPromptFamily("qwen2.5vl:3b")).toBe("qwen_vl");
    expect(visionDescribePrompt("moondream")).toBe(
      "Describe this image for search:",
    );
    expect(visionDescribePrompt("qwen2.5vl:3b")).toContain("sticker");
    expect(VISION_DESCRIBE_PROMPT.length).toBeGreaterThan(0);
    expect(structureEnrichPrompt("a blackboard on a wall")).toContain(
      "a blackboard on a wall",
    );
    expect(structureEnrichPrompt("x")).toContain("ONLY a single JSON object");
    expect(structureEnrichPrompt("x")).toContain("5 to 12");
  });

  it("rejects empty or schema-echo agent captions", () => {
    expect(() => parseVisionEnrichResult("")).toThrow();
    expect(() =>
      parseVisionEnrichResult(
        "The image shows a blackboard on a concrete wall.",
      ),
    ).toThrow(/JSON parse failed/);
    expect(() =>
      parseVisionEnrichResult(
        '{"caption":"one sentence visual description","scenario":"","tags":[]}',
      ),
    ).toThrow(/empty or placeholder/);
    expect(() =>
      parseVisionEnrichResult(
        '{"caption":"VOID","scenario":"VOID","tags":["VOID"]}',
      ),
    ).toThrow(/empty or placeholder/);
    expect(() =>
      parseVisionEnrichResult(
        '{"caption":"<a character holding balloons>","scenario":"party","tags":["HAPPY"]}',
      ),
    ).toThrow(/empty or placeholder/);
    const ok = parseVisionEnrichResult(
      '```json\n{"caption":"a blue cat under rain","scenario":"weather chat","tags":["CAT","RAIN"],}\n```',
    );
    expect(ok.aiCaption).toBe("a blue cat under rain");
    expect(ok.aiVisualTags).toEqual(["CAT", "RAIN"]);
  });

  it("splits comma-joined tags and drops SHORT/TAGS placeholders", () => {
    const ok = parseVisionEnrichResult(
      '{"caption":"fierce anime fighter","scenario":"hype reply","tags":["SHORT","TAGS","CHARACTER,FIERCE,MALE,MUSCULAR"]}',
    );
    expect(ok.aiVisualTags).toEqual([
      "CHARACTER",
      "FIERCE",
      "MALE",
      "MUSCULAR",
    ]);
  });

  it("detects sparse enrich (empty scenario/tags)", async () => {
    const { isSparseEnrich } = await import("../lib/search/vision-parse");
    expect(
      isSparseEnrich({
        aiCaption: "a cat",
        aiScenario: "",
        aiVisualTags: [],
      }),
    ).toBe(true);
    expect(
      isSparseEnrich({
        aiCaption: "a cat",
        aiScenario: "funny reply",
        aiVisualTags: ["CAT", "MEME", "REACTION"],
      }),
    ).toBe(false);
  });

  it("picks image thumbnail over gif; skips video/mp4 thumbnail", () => {
    expect(
      pickSearchEnrichMedia([
        { kind: MEDIA_KIND.gif, mimeType: "image/gif" },
        { kind: MEDIA_KIND.thumbnail, mimeType: "image/png" },
      ])?.kind,
    ).toBe(MEDIA_KIND.thumbnail);
    expect(
      pickSearchEnrichMedia([
        { kind: MEDIA_KIND.thumbnail, mimeType: "video/mp4" },
        { kind: MEDIA_KIND.video, mimeType: "video/mp4" },
      ]),
    ).toBeNull();
    expect(pickSearchEnrichMedia([{ kind: MEDIA_KIND.gif }])).toBeNull();
  });

  it("resizes vision input to jpeg within max edge", async () => {
    const sharp = (await import("sharp")).default;
    const png = await sharp({
      create: {
        width: 2000,
        height: 1000,
        channels: 3,
        background: { r: 0, g: 0, b: 255 },
      },
    })
      .png()
      .toBuffer();
    const b64 = await visionImageBase64(png);
    const meta = await sharp(Buffer.from(b64, "base64")).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.width).toBeLessThanOrEqual(512);
    expect(meta.height).toBeLessThanOrEqual(512);
  });
});
